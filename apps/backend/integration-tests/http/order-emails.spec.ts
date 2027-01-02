import { readFileSync } from "node:fs"
import path from "node:path"
import { medusaIntegrationTestRunner, TestEventUtils } from "@medusajs/test-utils"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import type { NotificationDTO } from "@medusajs/framework/types"
import {
  cancelOrderWorkflow,
  capturePaymentWorkflow,
  createOrderFulfillmentWorkflow,
  createOrderShipmentWorkflow,
} from "@medusajs/medusa/core-flows"
import { formatBRL } from "../../src/lib/email/format"
import {
  emailKey,
  recordEmailError,
  sendOrderEmail,
} from "../../src/lib/email/send-order-email"
import { addPaymentFlag } from "../../src/lib/mercadopago/flags"
import { loadStoreProfile } from "../../src/lib/store-profile"
import { simulateMelhorEnvio } from "../helpers/fake-melhorenvio"
import {
  fakeSes,
  htmlOf,
  subjectOf,
  textOf,
  toOf,
  type SesEmail,
} from "../helpers/fake-ses"
import { setupWholesaleFixture } from "../helpers/wholesale"

jest.setTimeout(120_000)
const profile = loadStoreProfile(`${__dirname}/../../../../stores/yespack/profile.json`)

const OWNER = "contato@yespack.com.br"
const COUPON = "BEMVINDO10"
const BUYER = { type: "pf", document: "52998224725", name: "[FICTÍCIO] Maria" }

const address = (postalCode: string) => ({
  first_name: "[FICTÍCIO]",
  last_name: "Maria",
  address_1: "[FICTÍCIO] Rua Um",
  city: "São Paulo",
  province: "SP",
  postal_code: postalCode,
  country_code: "br",
  phone: "11999999999",
  metadata: { number: "1", neighborhood: "Centro" },
})

// O cache de cotações vive no processo: um CEP por carrinho.
let nextPostalCode = 2000000
const postalCode = () => String(++nextPostalCode).padStart(8, "0")
let nextBuyer = 0
let nextIp = 0

/** Sem negrito nem comentários do React, com todo espaço como espaço comum. */
const flat = (value: string) =>
  value.replace(/<!--.*?-->|<\/?strong>/gs, "").replace(/[\s\u00a0]+/g, " ")

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let fixture: Awaited<ReturnType<typeof setupWholesaleFixture>>
    let shippingOptionId: string
    let headers: Record<string, string>

    beforeEach(async () => {
      await fakeSes.reset()
      simulateMelhorEnvio()
      const container = getContainer()
      fixture = await setupWholesaleFixture(container, profile)
      headers = { ...fixture.store.headers, "x-forwarded-for": `10.1.0.${++nextIp}` }
      const {
        data: [option],
      } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
        entity: "shipping_option",
        fields: ["id", "shipping_profile_id"],
        filters: { name: "Correios PAC" },
      })
      await container.resolve(ContainerRegistrationKeys.LINK).create({
        [Modules.PRODUCT]: { product_id: fixture.productId },
        [Modules.FULFILLMENT]: { shipping_profile_id: option.shipping_profile_id },
      })
      shippingOptionId = option.id
    })

    afterEach(() => jest.restoreAllMocks())

    const eventBus = () => getContainer().resolve(Modules.EVENT_BUS)
    const query = () => getContainer().resolve(ContainerRegistrationKeys.QUERY)

    const ok = async (url: string, body: unknown) => {
      const res = await api.post(url, body, { headers }).catch((e: any) => e.response)
      expect(res.status).toBe(200)
      return res.data
    }

    const createCoupon = () =>
      getContainer()
        .resolve(Modules.PROMOTION)
        .createPromotions([
          {
            code: COUPON,
            type: "standard",
            status: "active",
            is_automatic: false,
            application_method: {
              type: "percentage",
              target_type: "items",
              allocation: "across",
              value: 10,
              currency_code: profile.currency,
            },
          },
        ])

    /**
     * Pedido pela Store API (4 unidades de R$ 2,50, PAC de R$ 25), esperando os
     * subscribers do `order.placed`.
     */
    const placeOrder = async ({ coupon = false } = {}) => {
      const email = `comprador${++nextBuyer}@example.com`
      const { cart } = await ok("/store/carts", { region_id: fixture.regionId })
      await ok(`/store/carts/${cart.id}/line-items`, {
        variant_id: fixture.variantId,
        quantity: 4,
      })
      const cep = postalCode()
      await ok(`/store/carts/${cart.id}`, {
        email,
        shipping_address: address(cep),
        billing_address: address(cep),
        metadata: { buyer: BUYER },
      })
      if (coupon) {
        await ok(`/store/carts/${cart.id}/promotions`, { promo_codes: [COUPON] })
      }
      await ok(`/store/carts/${cart.id}/shipping-methods`, { option_id: shippingOptionId })
      const { payment_collection } = await ok("/store/payment-collections", {
        cart_id: cart.id,
      })
      await ok(`/store/payment-collections/${payment_collection.id}/payment-sessions`, {
        provider_id: "pp_system_default",
      })
      const placed = TestEventUtils.waitSubscribersExecution("order.placed", eventBus())
      const res = await ok(`/store/carts/${cart.id}/complete`, {})
      expect(res.type).toBe("order")
      await placed
      return { id: res.order.id as string, email, order: res.order }
    }

    const orderRow = async (id: string) => {
      const {
        data: [order],
      } = await query().graph({
        entity: "order",
        fields: ["id", "display_id", "total", "metadata", "items.id", "items.quantity"],
        filters: { id },
      })
      return order as any
    }

    /** A `idempotency_key` existe na tabela, mas falta no `NotificationDTO`. */
    const notifications = async (orderId: string) =>
      (await getContainer()
        .resolve(Modules.NOTIFICATION)
        .listNotifications({ resource_id: orderId })) as (NotificationDTO & {
        idempotency_key: string | null
      })[]

    const emailsTo = async (to: string) =>
      (await fakeSes.emails()).filter((email) => toOf(email).includes(to))

    const fulfill = async (orderId: string, itemId: string, quantity: number) => {
      const { result } = await createOrderFulfillmentWorkflow(getContainer()).run({
        input: { order_id: orderId, items: [{ id: itemId, quantity }] },
      })
      return result
    }

    const ship = async (
      orderId: string,
      fulfillmentId: string,
      itemId: string,
      quantity: number,
      { tracking = "AB123456789BR", no_notification = false } = {}
    ) => {
      const done = TestEventUtils.waitSubscribersExecution("shipment.created", eventBus())
      await createOrderShipmentWorkflow(getContainer()).run({
        input: {
          order_id: orderId,
          fulfillment_id: fulfillmentId,
          items: [{ id: itemId, quantity }],
          labels: [
            {
              tracking_number: tracking,
              tracking_url: `https://rastreio.test/${tracking}`,
              label_url: "",
            },
          ],
          no_notification,
        },
      })
      await done
    }

    it("GET /email/logo devolve o PNG", async () => {
      const res = await api.get("/email/logo", { responseType: "arraybuffer" })
      expect(res.status).toBe(200)
      expect(res.headers["content-type"]).toMatch(/^image\/png/)
      const logo = path.resolve(__dirname, "../../../../stores/yespack/email-logo.png")
      expect(Buffer.from(res.data).equals(readFileSync(logo))).toBe(true)
    })

    it("pedido criado manda a confirmação ao cliente e o aviso ao dono", async () => {
      await createCoupon()
      const { id, email } = await placeOrder({ coupon: true })
      const order = await orderRow(id)

      const emails = await fakeSes.emails()
      expect(emails).toHaveLength(2)
      const [customer] = await emailsTo(email)
      const [owner] = await emailsTo(OWNER)
      expect(subjectOf(customer)).toBe(`Recebemos o seu pedido nº ${order.display_id}`)
      expect(subjectOf(owner)).toBe(
        `Pedido novo nº ${order.display_id} — ${formatBRL(Number(order.total))}`
      )
      for (const sent of emails) {
        expect(sent.FromEmailAddress).toBe("Yespack <pedidos@yespack.com.br>")
        expect(sent.ConfigurationSetName).toBe("test")
        expect(htmlOf(sent)).toContain('src="https://api.test/email/logo"')
      }
      expect(htmlOf(owner)).toContain(`href="https://admin.test/app/orders/${id}"`)

      // Os valores vêm do query.graph do pedido de verdade (ORDER_EMAIL_FIELDS):
      // 4 × R$ 2,50, 10% de cupom, PAC de R$ 25.
      expect(Number(order.total)).toBe(34)
      for (const body of [flat(htmlOf(customer)), flat(textOf(customer))]) {
        expect(body).toContain("4 × R$ 2,50")
        expect(body).toContain("R$ 10,00")
        expect(body).toContain(COUPON)
        expect(body).toContain("− R$ 1,00")
        expect(body).toContain("R$ 25,00")
        expect(body).toContain("R$ 34,00")
        expect(body).toContain("Prazo: até 8 dias úteis")
      }

      const sent = await notifications(id)
      expect(
        sent.map((n) => [n.idempotency_key, n.status, n.template, n.channel]).sort()
      ).toEqual([
        [emailKey("order_confirmed", id), "success", "order_confirmed", "email"],
        [emailKey("owner_new_order", id), "success", "owner_new_order", "email"],
      ])
    })

    it("o mesmo order.placed entregue duas vezes ao mesmo tempo manda um e-mail só", async () => {
      // A primeira entrega falha nos dois: as notificações ficam `failure`, e o
      // módulo reenvia as duas na próxima.
      const email = `comprador${nextBuyer + 1}@example.com`
      await fakeSes.failFor(email, "MessageRejected")
      await fakeSes.failFor(OWNER, "MessageRejected")
      const { id } = await placeOrder()
      expect((await notifications(id)).map((n) => n.status)).toEqual(["failure", "failure"])
      await fakeSes.reset()

      const twice = TestEventUtils.waitSubscribersExecution("order.placed", eventBus(), {
        triggerCount: 2,
      })
      await eventBus().emit([
        { name: "order.placed", data: { id } },
        { name: "order.placed", data: { id } },
      ])
      await twice

      expect(await emailsTo(email)).toHaveLength(1)
      expect(await emailsTo(OWNER)).toHaveLength(1)
      expect(await fakeSes.emails()).toHaveLength(2)
      const rows = await notifications(id)
      expect(rows.map((n) => [n.idempotency_key, n.status]).sort()).toEqual([
        [emailKey("order_confirmed", id), "success"],
        [emailKey("owner_new_order", id), "success"],
      ])
      expect((await orderRow(id)).metadata.email_errors).toEqual({})
    })

    it("duas chamadas simultâneas de sendOrderEmail com a mesma chave: uma manda, a outra pula", async () => {
      const { id, email } = await placeOrder()
      await fakeSes.reset()

      const results = await Promise.all([
        sendOrderEmail(getContainer(), { kind: "order_canceled", orderId: id }),
        sendOrderEmail(getContainer(), { kind: "order_canceled", orderId: id }),
      ])
      expect(results.map((r) => r.status).sort()).toEqual(["sent", "skipped"])
      expect(await emailsTo(email)).toHaveLength(1)
      expect(
        (await notifications(id)).filter(
          (n) => n.idempotency_key === emailKey("order_canceled", id)
        )
      ).toHaveLength(1)
    })

    it("e-mail de envio sem fulfillment: failed com a razão, sem lançar", async () => {
      const { id } = await placeOrder()
      await expect(
        sendOrderEmail(getContainer(), { kind: "order_shipped", orderId: id })
      ).resolves.toEqual({
        status: "failed",
        reason: "O e-mail de envio precisa do fulfillment.",
      })
    })

    /** Espia o logger do container e devolve as linhas. */
    const captureLogs = () => {
      const logger = getContainer().resolve(ContainerRegistrationKeys.LOGGER)
      const lines: string[] = []
      for (const level of ["info", "warn", "error", "debug", "log"] as const) {
        jest.spyOn(logger, level).mockImplementation(((...args: unknown[]) => {
          lines.push(args.map(String).join(" "))
        }) as never)
      }
      return lines
    }

    it("falha antes do envio (banco): email_errors com a razão fixa e o log só com o nome do erro", async () => {
      const { id, email } = await placeOrder()
      const lines = captureLogs()
      jest
        .spyOn(getContainer().resolve(Modules.NOTIFICATION), "listNotifications")
        .mockRejectedValueOnce(new TypeError(`falha lendo ${email}`))

      const result = await sendOrderEmail(getContainer(), { kind: "order_canceled", orderId: id })

      expect(result).toEqual({ status: "failed", reason: "Falha ao preparar o e-mail." })
      expect((await orderRow(id)).metadata.email_errors).toEqual({
        [emailKey("order_canceled", id)]: {
          reason: "Falha ao preparar o e-mail.",
          at: expect.any(String),
        },
      })
      expect(lines.some((line) => line.includes(id) && line.includes("TypeError"))).toBe(true)
      expect(lines.filter((line) => line.includes(email))).toEqual([])
    })

    it("trava que não sai: email_errors com a razão fixa, sem lançar", async () => {
      const { id } = await placeOrder()
      const locking = getContainer().resolve(Modules.LOCKING)
      jest
        .spyOn(locking, "execute")
        .mockRejectedValueOnce(new Error("Timed-out acquiring lock."))

      const result = await sendOrderEmail(getContainer(), { kind: "order_canceled", orderId: id })

      expect(result).toEqual({ status: "failed", reason: "Falha ao preparar o e-mail." })
      expect(
        (await orderRow(id)).metadata.email_errors[emailKey("order_canceled", id)].reason
      ).toBe("Falha ao preparar o e-mail.")
    })

    it("notificação pendente com a mesma chave: pula e loga o pedido e o tipo", async () => {
      const { id, email } = await placeOrder()
      await fakeSes.reset()
      const lines = captureLogs()
      jest
        .spyOn(getContainer().resolve(Modules.NOTIFICATION), "listNotifications")
        .mockResolvedValueOnce([{ id: "noti_1", status: "pending" }] as never)

      const result = await sendOrderEmail(getContainer(), { kind: "order_canceled", orderId: id })

      expect(result).toEqual({ status: "skipped" })
      expect(await fakeSes.emails()).toEqual([])
      expect(
        lines.some((line) => line.includes(id) && line.includes("order_canceled"))
      ).toBe(true)
      expect(lines.filter((line) => line.includes(email))).toEqual([])
    })

    it("marca de pagamento e falha de e-mail ao mesmo tempo: as duas ficam no pedido", async () => {
      const { id } = await placeOrder()
      const container = getContainer()
      const flags = Array.from({ length: 4 }, (_, i) =>
        addPaymentFlag(container, id, {
          type: "total_divergente",
          mp_order_id: `ORD${i}`,
          detail: { i },
          at: new Date().toISOString(),
        })
      )
      const errors = Array.from({ length: 4 }, (_, i) =>
        recordEmailError(container, id, `order_canceled:${id}:${i}`, {
          reason: "x",
          at: new Date().toISOString(),
        })
      )
      await Promise.all([...flags, ...errors])

      const { metadata } = await orderRow(id)
      expect((metadata.payment_flags as any[]).map((f) => f.mp_order_id).sort()).toEqual([
        "ORD0",
        "ORD1",
        "ORD2",
        "ORD3",
      ])
      expect(Object.keys(metadata.email_errors).sort()).toEqual(
        [0, 1, 2, 3].map((i) => `order_canceled:${id}:${i}`)
      )
    })

    it('envio registrado manda "foi enviado" com o código de rastreio', async () => {
      const { id, email } = await placeOrder()
      const order = await orderRow(id)
      const item = order.items[0]
      const fulfillment = await fulfill(id, item.id, 4)
      await fakeSes.reset()

      await ship(id, fulfillment.id, item.id, 4)

      const emails = await fakeSes.emails()
      expect(emails).toHaveLength(1)
      const [shipped] = emails
      expect(toOf(shipped)).toEqual([email])
      expect(subjectOf(shipped)).toBe(`O seu pedido nº ${order.display_id} foi enviado`)
      expect(flat(textOf(shipped))).toContain("Código de rastreio: AB123456789BR")
      expect(htmlOf(shipped)).toContain('href="https://rastreio.test/AB123456789BR"')
      expect(flat(textOf(shipped))).toContain("Correios")

      const [row] = (await notifications(id)).filter(
        (n) => n.template === "order_shipped"
      )
      expect(row).toMatchObject({
        status: "success",
        idempotency_key: emailKey("order_shipped", id, fulfillment.id),
        data: { fulfillment_id: fulfillment.id },
      })
    })

    it("envio com no_notification não manda nada", async () => {
      const { id } = await placeOrder()
      const item = (await orderRow(id)).items[0]
      const fulfillment = await fulfill(id, item.id, 4)
      await fakeSes.reset()

      await ship(id, fulfillment.id, item.id, 4, { no_notification: true })

      expect(await fakeSes.emails()).toEqual([])
      expect(
        (await notifications(id)).filter((n) => n.template === "order_shipped")
      ).toEqual([])
    })

    it("dois fulfillments do mesmo pedido mandam dois e-mails de envio", async () => {
      const { id } = await placeOrder()
      const item = (await orderRow(id)).items[0]
      const first = await fulfill(id, item.id, 2)
      const second = await fulfill(id, item.id, 2)
      await fakeSes.reset()

      await ship(id, first.id, item.id, 2, { tracking: "AA111111111BR" })
      await ship(id, second.id, item.id, 2, { tracking: "BB222222222BR" })

      const texts = (await fakeSes.emails()).map((e) => flat(textOf(e)))
      expect(texts).toHaveLength(2)
      expect(texts[0]).toContain("AA111111111BR")
      expect(texts[1]).toContain("BB222222222BR")
      expect(
        (await notifications(id))
          .filter((n) => n.template === "order_shipped")
          .map((n) => n.idempotency_key)
          .sort()
      ).toEqual(
        [emailKey("order_shipped", id, first.id), emailKey("order_shipped", id, second.id)].sort()
      )
    })

    it('cancelamento manda "foi cancelado"', async () => {
      const { id, email } = await placeOrder()
      const order = await orderRow(id)
      const confirmation = (await fakeSes.emails()).find((e: SesEmail) =>
        subjectOf(e).startsWith("Recebemos")
      )
      const totalLine = /Total R\$\s?[\d.,]+/.exec(flat(textOf(confirmation!)))?.[0]
      expect(totalLine).toBeDefined()
      // Pago, como na loja: o cancelamento devolve o valor e zera o total corrente.
      const {
        data: [paid],
      } = await getContainer()
        .resolve(ContainerRegistrationKeys.QUERY)
        .graph({
          entity: "order",
          fields: ["payment_collections.payments.id"],
          filters: { id },
        })
      const paymentId = (paid as any).payment_collections[0].payments[0].id as string
      await capturePaymentWorkflow(getContainer()).run({ input: { payment_id: paymentId } })
      await fakeSes.reset()

      const canceled = TestEventUtils.waitSubscribersExecution("order.canceled", eventBus())
      await cancelOrderWorkflow(getContainer()).run({ input: { order_id: id } })
      await canceled

      const emails: SesEmail[] = await fakeSes.emails()
      expect(emails.map((e) => [toOf(e), subjectOf(e)])).toEqual([
        [[email], `O seu pedido nº ${order.display_id} foi cancelado`],
      ])
      expect(flat(textOf(emails[0]))).toContain(
        "Se houve cobrança, o valor será devolvido pelo Mercado Pago."
      )
      // O cancelamento zera o total corrente do pedido; o e-mail mostra o original.
      expect(flat(textOf(emails[0]))).toContain(totalLine)
    })

    it("SES recusa o destinatário: o pedido existe, a notificação fica failure e email_errors guarda a razão", async () => {
      const email = `comprador${nextBuyer + 1}@example.com`
      await fakeSes.failFor(email, "MessageRejected")

      const { id } = await placeOrder()

      const order = await orderRow(id)
      expect(order.id).toBe(id)
      const key = emailKey("order_confirmed", id)
      expect(order.metadata.email_errors).toEqual({
        [key]: {
          reason: "O SES recusou o e-mail: endereço inválido ou bloqueado. (MessageRejected)",
          at: expect.any(String),
        },
      })
      const rows = await notifications(id)
      expect(rows.find((n) => n.idempotency_key === key)?.status).toBe("failure")
      // O aviso ao dono sai mesmo assim.
      expect(await emailsTo(OWNER)).toHaveLength(1)
      expect(await emailsTo(email)).toEqual([])

      // O reenvio que dá certo apaga a entrada.
      await fakeSes.reset()
      const result = await sendOrderEmail(getContainer(), {
        kind: "order_confirmed",
        orderId: id,
        resend: true,
      })
      expect(result).toEqual({ status: "sent" })
      expect((await orderRow(id)).metadata.email_errors ?? {}).toEqual({})
    })

    it("limite do SES: a falha é gravada e relançada; a nova tentativa manda com a mesma chave", async () => {
      const { id, email } = await placeOrder()
      const key = emailKey("order_canceled", id)
      await fakeSes.failFor(email, "TooManyRequestsException")

      await expect(
        sendOrderEmail(getContainer(), { kind: "order_canceled", orderId: id })
      ).rejects.toThrow("O limite de envio do SES foi atingido.")
      expect((await orderRow(id)).metadata.email_errors[key].reason).toBe(
        "O limite de envio do SES foi atingido. Tente de novo em instantes. (TooManyRequestsException)"
      )
      expect((await notifications(id)).find((n) => n.idempotency_key === key)?.status).toBe(
        "failure"
      )

      await fakeSes.reset()
      expect(
        await sendOrderEmail(getContainer(), { kind: "order_canceled", orderId: id })
      ).toEqual({ status: "sent" })
      expect(await emailsTo(email)).toHaveLength(1)
      expect((await orderRow(id)).metadata.email_errors).toEqual({})
      const rows = (await notifications(id)).filter((n) => n.idempotency_key === key)
      expect(rows.map((n) => n.status)).toEqual(["success"])
    })

    it("logs não têm o e-mail do cliente", async () => {
      const logger = getContainer().resolve(ContainerRegistrationKeys.LOGGER)
      const lines: string[] = []
      for (const level of ["info", "warn", "error", "debug", "log"] as const) {
        jest.spyOn(logger, level).mockImplementation(((...args: unknown[]) => {
          lines.push(args.map(String).join(" "))
        }) as never)
      }
      const email = `comprador${nextBuyer + 1}@example.com`
      await fakeSes.failFor(email, "MessageRejected")

      const { id } = await placeOrder()
      const item = (await orderRow(id)).items[0]
      const fulfillment = await fulfill(id, item.id, 4)
      await ship(id, fulfillment.id, item.id, 4)

      expect(lines.some((line) => line.includes(id))).toBe(true)
      expect(lines.filter((line) => line.includes(email))).toEqual([])
      expect(lines.filter((line) => line.includes(BUYER.name))).toEqual([])
    })
  },
})
