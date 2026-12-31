import { medusaIntegrationTestRunner, TestEventUtils } from "@medusajs/test-utils"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  cancelOrderWorkflow,
  createOrderFulfillmentWorkflow,
  createOrderShipmentWorkflow,
} from "@medusajs/medusa/core-flows"
import { loadStoreProfile } from "../../src/lib/store-profile"
import { simulateMelhorEnvio } from "../helpers/fake-melhorenvio"
import { fakeSes, toOf } from "../helpers/fake-ses"
import { setupWholesaleFixture } from "../helpers/wholesale"

jest.setTimeout(120_000)
const profile = loadStoreProfile(`${__dirname}/../../../../stores/yespack/profile.json`)

const OWNER = "contato@yespack.com.br"
const REFUSED = "O SES recusou o e-mail: endereço inválido ou bloqueado. (MessageRejected)"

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
let nextPostalCode = 3000000
const postalCode = () => String(++nextPostalCode).padStart(8, "0")
let nextBuyer = 0
let nextIp = 0

const nextEmail = () => `cliente${nextBuyer + 1}@example.com`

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
      headers = { ...fixture.store.headers, "x-forwarded-for": `10.2.0.${++nextIp}` }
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
    const fail = (e: any) => e.response

    const ok = async (url: string, body: unknown) => {
      const res = await api.post(url, body, { headers }).catch(fail)
      expect(res.status).toBe(200)
      return res.data
    }

    /** Pedido pela Store API, esperando os e-mails do `order.placed`. */
    const placeOrder = async () => {
      const email = `cliente${++nextBuyer}@example.com`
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
        metadata: {
          buyer: { type: "pf", document: "52998224725", name: "[FICTÍCIO] Maria" },
        },
      })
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
      return { id: res.order.id as string, email }
    }

    const orderRow = async (id: string) => {
      const {
        data: [order],
      } = await getContainer()
        .resolve(ContainerRegistrationKeys.QUERY)
        .graph({
          entity: "order",
          fields: ["id", "email", "metadata", "items.id"],
          filters: { id },
        })
      return order as any
    }

    const list = (id: string, config: unknown = fixture.admin) =>
      api.get(`/admin/orders/${id}/emails`, config).catch(fail)

    const resend = (id: string, body: unknown, config: unknown = fixture.admin) =>
      api.post(`/admin/orders/${id}/emails/resend`, body, config).catch(fail)

    const lineOf = async (id: string, kind: string) =>
      (await list(id)).data.emails.find((line: any) => line.kind === kind)

    const fulfill = async (orderId: string, quantity: number) => {
      const item = (await orderRow(orderId)).items[0]
      const { result } = await createOrderFulfillmentWorkflow(getContainer()).run({
        input: { order_id: orderId, items: [{ id: item.id, quantity }] },
      })
      return { id: result.id, itemId: item.id as string }
    }

    const ship = async (orderId: string, quantity: number) => {
      const { id, itemId } = await fulfill(orderId, quantity)
      const done = TestEventUtils.waitSubscribersExecution("shipment.created", eventBus())
      await createOrderShipmentWorkflow(getContainer()).run({
        input: {
          order_id: orderId,
          fulfillment_id: id,
          items: [{ id: itemId, quantity }],
          labels: [],
        },
      })
      await done
      return id
    }

    /** O mesmo evento entregue outra vez, esperando os subscribers. */
    const replay = async (name: string, data: { id: string }) => {
      const done = TestEventUtils.waitSubscribersExecution(name, eventBus())
      await eventBus().emit([{ name, data }])
      await done
    }

    describe("GET /admin/orders/:id/emails", () => {
      it("lista a confirmação enviada com a data e o aviso ao dono", async () => {
        const { id, email } = await placeOrder()

        const res = await list(id)

        expect(res.status).toBe(200)
        const line = (kind: string, to: string) => ({
          kind,
          fulfillment_id: null,
          status: "sent",
          sent_at: expect.any(String),
          reason: null,
          to,
        })
        expect(res.data).toEqual({
          email,
          emails: [line("order_confirmed", email), line("owner_new_order", OWNER)],
        })
      })

      it("falha aparece como failed com a razão em português", async () => {
        const email = nextEmail()
        await fakeSes.failFor(email, "MessageRejected")
        const { id } = await placeOrder()

        expect(await lineOf(id, "order_confirmed")).toEqual({
          kind: "order_confirmed",
          fulfillment_id: null,
          status: "failed",
          sent_at: null,
          reason: REFUSED,
          to: email,
        })
      })

      it("uma linha por envio registrado e a do cancelamento só no pedido cancelado", async () => {
        const { id } = await placeOrder()
        const shipped = await ship(id, 2)
        // Separado e não enviado: fica fora da lista.
        await fulfill(id, 2)

        const lines = (await list(id)).data.emails
        expect(lines.map((l: any) => [l.kind, l.fulfillment_id, l.status])).toEqual([
          ["order_confirmed", null, "sent"],
          ["order_shipped", shipped, "sent"],
          ["owner_new_order", null, "sent"],
        ])

        const other = await placeOrder()
        const canceled = TestEventUtils.waitSubscribersExecution("order.canceled", eventBus())
        await cancelOrderWorkflow(getContainer()).run({ input: { order_id: other.id } })
        await canceled
        expect(await lineOf(other.id, "order_canceled")).toMatchObject({ status: "sent" })
      })

      it("dois envios com um e-mail falho: cada linha com o seu fulfillment e status", async () => {
        const { id, email } = await placeOrder()
        const first = await ship(id, 2)
        await fakeSes.failFor(email, "MessageRejected")
        const second = await ship(id, 2)

        const shipped = (await list(id)).data.emails.filter(
          (l: any) => l.kind === "order_shipped"
        )
        expect(
          shipped.map((l: any) => [l.fulfillment_id, l.status, l.reason])
        ).toEqual([
          [first, "sent", null],
          [second, "failed", REFUSED],
        ])
      })

      it("pedido que não existe → 404", async () => {
        expect((await list("order_nao_existe")).status).toBe(404)
      })
    })

    describe("POST /admin/orders/:id/emails/resend", () => {
      it("reenviar a confirmação manda de novo e a linha volta a sent", async () => {
        const email = nextEmail()
        await fakeSes.failFor(email, "MessageRejected")
        const { id } = await placeOrder()
        await fakeSes.reset()

        const res = await resend(id, { kind: "order_confirmed" })

        expect(res.status).toBe(200)
        expect(res.data).toEqual({ status: "sent" })
        expect((await fakeSes.emails()).map(toOf)).toEqual([[email]])
        expect(await lineOf(id, "order_confirmed")).toMatchObject({
          status: "sent",
          sent_at: expect.any(String),
          reason: null,
        })
        // Já enviado: o reenvio manda de novo.
        expect((await resend(id, { kind: "order_confirmed" })).data).toEqual({
          status: "sent",
        })
        expect(await fakeSes.emails()).toHaveLength(2)
        expect((await orderRow(id)).metadata.email_changes).toBeUndefined()
      })

      it("depois de um reenvio que deu certo, o evento repetido não manda de novo", async () => {
        const email = nextEmail()
        await fakeSes.failFor(email, "MessageRejected")
        const { id } = await placeOrder()
        await fakeSes.reset()
        expect((await resend(id, { kind: "order_confirmed" })).data).toEqual({
          status: "sent",
        })

        await replay("order.placed", { id })

        expect((await fakeSes.emails()).map(toOf)).toEqual([[email]])
        expect(await lineOf(id, "order_confirmed")).toMatchObject({
          status: "sent",
          reason: null,
        })
      })

      it("envio reenviado com sucesso: o shipment.created repetido não manda de novo", async () => {
        const { id, email } = await placeOrder()
        await fakeSes.failFor(email, "MessageRejected")
        const shipped = await ship(id, 2)
        await fakeSes.reset()
        const body = { kind: "order_shipped", fulfillment_id: shipped }
        expect((await resend(id, body)).data).toEqual({ status: "sent" })

        await replay("shipment.created", { id: shipped })

        expect((await fakeSes.emails()).map(toOf)).toEqual([[email]])
        // O sucesso é por fulfillment: o outro envio continua tendo o seu e-mail.
        await ship(id, 2)
        expect(await fakeSes.emails()).toHaveLength(2)
      })

      it("limite do SES no reenvio: responde failed com a razão", async () => {
        const { id, email } = await placeOrder()
        await fakeSes.failFor(email, "TooManyRequestsException")

        const res = await resend(id, { kind: "order_confirmed" })

        const reason =
          "O limite de envio do SES foi atingido. Tente de novo em instantes. (TooManyRequestsException)"
        expect(res.status).toBe(200)
        expect(res.data).toEqual({ status: "failed", reason })
        expect(await lineOf(id, "order_confirmed")).toMatchObject({
          status: "failed",
          reason,
        })
      })

      it("reenviar com outro endereço grava o novo order.email, guarda o anterior em email_changes e envia para o novo", async () => {
        const { id, email } = await placeOrder()
        await fakeSes.reset()

        const res = await resend(id, { kind: "order_confirmed", email: "novo@example.com" })

        expect(res.data).toEqual({ status: "sent" })
        const order = await orderRow(id)
        expect(order.email).toBe("novo@example.com")
        expect(order.metadata.email_changes).toEqual([
          { from: email, to: "novo@example.com", at: expect.any(String) },
        ])
        expect((await fakeSes.emails()).map(toOf)).toEqual([["novo@example.com"]])
        expect((await list(id)).data.email).toBe("novo@example.com")

        // O mesmo endereço de novo não vira outra troca.
        await resend(id, { kind: "order_confirmed", email: "novo@example.com" })
        expect((await orderRow(id)).metadata.email_changes).toHaveLength(1)
      })

      it("endereço com espaços e maiúsculas é gravado aparado e em minúsculas", async () => {
        const { id } = await placeOrder()
        await fakeSes.reset()

        const res = await resend(id, {
          kind: "order_confirmed",
          email: "  Outro.Endereco@Example.COM ",
        })

        expect(res.data).toEqual({ status: "sent" })
        expect((await orderRow(id)).email).toBe("outro.endereco@example.com")
        expect((await fakeSes.emails()).map(toOf)).toEqual([["outro.endereco@example.com"]])
      })

      it("o mesmo endereço com outra caixa não troca o order.email nem entra em email_changes", async () => {
        const { id } = await placeOrder()
        const stored = "Maria.Silva@Example.com"
        await getContainer().resolve(Modules.ORDER).updateOrders(id, { email: stored })
        await fakeSes.reset()

        const res = await resend(id, {
          kind: "order_confirmed",
          email: "maria.silva@example.com",
        })

        expect(res.data).toEqual({ status: "sent" })
        const order = await orderRow(id)
        expect(order.email).toBe(stored)
        expect(order.metadata.email_changes).toBeUndefined()
        expect((await fakeSes.emails()).map(toOf)).toEqual([[stored]])
      })

      it('endereço inválido → 400 com "Informe um e-mail válido." e nada é enviado', async () => {
        const { id, email } = await placeOrder()
        await fakeSes.reset()

        for (const invalid of ["nao-e-email", "   "]) {
          const res = await resend(id, { kind: "order_confirmed", email: invalid })
          expect(res.status).toBe(400)
          expect(res.data.message).toBe("Invalid request: Informe um e-mail válido.")
        }
        expect(await fakeSes.emails()).toEqual([])
        expect((await orderRow(id)).email).toBe(email)
      })

      it("order_shipped sem fulfillment_id ou com fulfillment de outro pedido → 400", async () => {
        const { id } = await placeOrder()
        const other = await placeOrder()
        const foreign = await ship(other.id, 4)
        const unshipped = await fulfill(id, 4)
        await fakeSes.reset()

        for (const fulfillment_id of [undefined, foreign, unshipped.id]) {
          const res = await resend(id, {
            kind: "order_shipped",
            fulfillment_id,
            email: "novo@example.com",
          })
          expect(res.status).toBe(400)
        }
        expect(await fakeSes.emails()).toEqual([])
        expect((await orderRow(id)).email).not.toBe("novo@example.com")

        const res = await resend(other.id, { kind: "order_shipped", fulfillment_id: foreign })
        expect(res.data).toEqual({ status: "sent" })
        expect((await fakeSes.emails()).map(toOf)).toEqual([[other.email]])
      })

      it("order_canceled em pedido que não foi cancelado → 400", async () => {
        const { id } = await placeOrder()
        await fakeSes.reset()

        expect((await resend(id, { kind: "order_canceled" })).status).toBe(400)
        expect(await fakeSes.emails()).toEqual([])
      })

      it("owner_new_order → 400", async () => {
        const { id } = await placeOrder()
        await fakeSes.reset()

        expect((await resend(id, { kind: "owner_new_order" })).status).toBe(400)
        expect(await fakeSes.emails()).toEqual([])
      })

      it("sem login de admin → 401", async () => {
        const { id } = await placeOrder()
        await fakeSes.reset()

        expect((await list(id, {})).status).toBe(401)
        expect((await resend(id, { kind: "order_confirmed" }, {})).status).toBe(401)
        expect(await fakeSes.emails()).toEqual([])
      })
    })
  },
})
