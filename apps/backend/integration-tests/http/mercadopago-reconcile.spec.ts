import { medusaIntegrationTestRunner, TestEventUtils } from "@medusajs/test-utils"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { adoptionToken } from "../../src/lib/mercadopago/adoption"
import { reconcileMercadoPagoOrder } from "../../src/lib/mercadopago/reconcile"
import { MERCADOPAGO_PROVIDER_ID } from "../../src/modules/mercadopago-payment"
import reconcileMercadoPagoJob from "../../src/jobs/reconcile-mercadopago"
import { loadStoreProfile } from "../../src/lib/store-profile"
import { FakeMercadoPago, signedWebhookHeaders } from "../helpers/fake-mercadopago"
import { setupWholesaleFixture } from "../helpers/wholesale"

jest.setTimeout(120_000)
const profile = loadStoreProfile(`${__dirname}/../../../../stores/yespack/profile.json`)

const SECRET = process.env.MERCADOPAGO_WEBHOOK_SECRET!
const WEBHOOK = "/hooks/payment/mercadopago_mercadopago"

const BUYER = { type: "pf", document: "52998224725", name: "[FICTÍCIO] Maria" }

const ADDRESS = {
  first_name: "[FICTÍCIO]",
  last_name: "Maria",
  address_1: "[FICTÍCIO] Rua Um",
  city: "São Paulo",
  province: "SP",
  postal_code: "01001000",
  country_code: "br",
  phone: "11999999999",
  metadata: { number: "1", neighborhood: "Centro" },
}

const fake = new FakeMercadoPago()

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let fixture: Awaited<ReturnType<typeof setupWholesaleFixture>>
    let shippingOptionId: string

    beforeAll(() => fake.start())
    afterAll(() => fake.stop())

    beforeEach(async () => {
      fake.reset()
      fixture = await setupWholesaleFixture(getContainer(), profile)
      const container = getContainer()
      const {
        data: [option],
      } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
        entity: "shipping_option",
        fields: ["id", "shipping_profile_id"],
        filters: { name: profile.testShipping!.name },
      })
      await container.resolve(ContainerRegistrationKeys.LINK).create({
        [Modules.PRODUCT]: { product_id: fixture.productId },
        [Modules.FULFILLMENT]: { shipping_profile_id: option.shipping_profile_id },
      })
      shippingOptionId = option.id
    })

    afterEach(() => jest.restoreAllMocks())

    const query = () => getContainer().resolve(ContainerRegistrationKeys.QUERY)

    const post = (url: string, body: unknown, config: unknown = fixture.store) =>
      api.post(url, body, config).catch((e: any) => e.response)

    const ok = async (url: string, body: unknown) => {
      const res = await post(url, body)
      expect(res.status).toBe(200)
      return res.data
    }

    /** Carrinho pronto para concluir, sem sessão de pagamento. */
    const prepareCart = async () => {
      const { cart } = await ok("/store/carts", { region_id: fixture.regionId })
      await ok(`/store/carts/${cart.id}/line-items`, {
        variant_id: fixture.variantId,
        quantity: 4,
      })
      await ok(`/store/carts/${cart.id}`, {
        email: "comprador@example.com",
        shipping_address: ADDRESS,
        billing_address: ADDRESS,
        metadata: { buyer: BUYER },
      })
      await ok(`/store/carts/${cart.id}/shipping-methods`, {
        option_id: shippingOptionId,
      })
      const { payment_collection } = await ok("/store/payment-collections", {
        cart_id: cart.id,
      })
      return { cartId: cart.id as string, collectionId: payment_collection.id as string }
    }

    const startSession = (collectionId: string, data: Record<string, unknown> = {}) =>
      post(`/store/payment-collections/${collectionId}/payment-sessions`, {
        provider_id: MERCADOPAGO_PROVIDER_ID,
        data,
      })

    const sessions = async (collectionId: string) => {
      const { data } = await query().graph({
        entity: "payment_session",
        fields: ["id", "status", "data", "payment.id", "payment.canceled_at"],
        filters: { payment_collection_id: collectionId },
      })
      return data as any[]
    }

    /** Carrinho com a sessão do MP iniciada pela Store API. */
    const cartWithSession = async () => {
      const cart = await prepareCart()
      const res = await startSession(cart.collectionId)
      expect(res.status).toBe(200)
      const [session] = await sessions(cart.collectionId)
      return { ...cart, mpOrderId: session.data.mp_order_id as string }
    }

    const orderIdOf = async (cartId: string): Promise<string | undefined> => {
      const { data } = await query().graph({
        entity: "order_cart",
        fields: ["order_id"],
        filters: { cart_id: cartId },
      })
      return data[0]?.order_id
    }

    const allOrders = () => getContainer().resolve(Modules.ORDER).listOrders({})

    const orderPayments = async (orderId: string) => {
      const {
        data: [order],
      } = await query().graph({
        entity: "order",
        fields: [
          "id",
          "total",
          "payment_collections.payments.id",
          "payment_collections.payments.captured_at",
          "payment_collections.payments.canceled_at",
        ],
        filters: { id: orderId },
      })
      return order as any
    }

    const cartRecord = async (cartId: string) => {
      const {
        data: [cart],
      } = await query().graph({
        entity: "cart",
        fields: ["id", "total", "metadata", "completed_at"],
        filters: { id: cartId },
      })
      return cart as any
    }

    const webhook = (mpOrderId: string, headers: Record<string, string>) =>
      api
        .post(
          WEBHOOK,
          { type: "order", action: "order.processed", data: { id: mpOrderId } },
          { headers }
        )
        .catch((e: any) => e.response)

    /** Manda o webhook e espera os subscribers (o evento tem 5 s de atraso). */
    const deliver = async (mpOrderId: string, headers: Record<string, string>) => {
      const done = TestEventUtils.waitSubscribersExecution(
        "payment.webhook_received",
        getContainer().resolve(Modules.EVENT_BUS)
      )
      const res = await webhook(mpOrderId, headers)
      expect(res.status).toBe(200)
      await done
    }

    const waitForOrder = async (cartId: string, timeoutMs = 20_000) => {
      const until = Date.now() + timeoutMs
      while (Date.now() < until) {
        const id = await orderIdOf(cartId)
        if (id) {
          return id
        }
        await new Promise((resolve) => setTimeout(resolve, 250))
      }
      return undefined
    }

    const sync = (cartId: string) =>
      post(`/store/mercadopago/carts/${cartId}/sync`, {})

    it("approved order places one order", async () => {
      const { cartId, mpOrderId } = await cartWithSession()
      fake.approve(mpOrderId)

      await deliver(mpOrderId, signedWebhookHeaders(SECRET, mpOrderId))

      const orderId = await waitForOrder(cartId)
      expect(orderId).toBeDefined()
      const order = await orderPayments(orderId!)
      const cart = await cartRecord(cartId)
      expect(Number(order.total)).toBe(Number(cart.total))
      const payments = order.payment_collections.flatMap((pc: any) => pc.payments)
      expect(payments).toHaveLength(1)
      expect(payments[0].captured_at).toBeTruthy()
      expect(fake.moneyCalls()).toEqual([])
    })

    it("repeated webhook keeps one order", async () => {
      const { cartId, mpOrderId } = await cartWithSession()
      fake.approve(mpOrderId)

      await deliver(mpOrderId, signedWebhookHeaders(SECRET, mpOrderId))
      await deliver(mpOrderId, signedWebhookHeaders(SECRET, mpOrderId))

      expect(await orderIdOf(cartId)).toBeDefined()
      expect(await allOrders()).toHaveLength(1)
      expect(fake.moneyCalls()).toEqual([])
    })

    it("bad signature changes nothing", async () => {
      const { cartId, mpOrderId } = await cartWithSession()
      fake.approve(mpOrderId)
      const warn = jest.spyOn(
        getContainer().resolve(ContainerRegistrationKeys.LOGGER),
        "warn"
      )
      const headers = signedWebhookHeaders(SECRET, mpOrderId)
      // Troca o primeiro caractere da assinatura por outro (nunca pelo mesmo).
      headers["x-signature"] = headers["x-signature"].replace(
        /v1=(\w)/,
        (_, first: string) => `v1=${first === "0" ? "1" : "0"}`
      )

      await deliver(mpOrderId, headers)

      expect(await orderIdOf(cartId)).toBeUndefined()
      const messages = warn.mock.calls.map((call) => String(call[0]))
      expect(messages.some((m) => m.includes("assinatura"))).toBe(true)
      expect(messages.join("\n")).not.toContain(mpOrderId)
      expect(fake.calls.filter((call) => call.method === "GET")).toEqual([])
    })

    it("concurrent reconcile places one order", async () => {
      const { cartId, mpOrderId } = await cartWithSession()
      fake.approve(mpOrderId)

      const [first, second, synced] = await Promise.all([
        reconcileMercadoPagoOrder(getContainer(), mpOrderId),
        reconcileMercadoPagoOrder(getContainer(), mpOrderId),
        sync(cartId),
      ])

      const orderId = await orderIdOf(cartId)
      expect(await allOrders()).toHaveLength(1)
      expect([first.kind, second.kind].sort()).toEqual(
        expect.arrayContaining(["already_placed"])
      )
      for (const outcome of [first, second]) {
        expect(["placed", "already_placed"]).toContain(outcome.kind)
        expect(outcome.order_id).toBe(orderId)
      }
      expect(synced.status).toBe(200)
      expect(synced.data).toEqual({ state: "placed", order_id: orderId })
    })

    it("pending order waits", async () => {
      const { cartId, mpOrderId } = await cartWithSession()

      const res = await sync(cartId)

      expect(res.status).toBe(200)
      expect(res.data).toEqual({
        state: "waiting",
        checkout_url: fake.orders.get(mpOrderId)!.checkout_url,
      })
      expect(await orderIdOf(cartId)).toBeUndefined()
    })

    it("sync without a session answers none", async () => {
      const { cartId } = await prepareCart()

      const res = await sync(cartId)

      expect(res.status).toBe(200)
      expect(res.data).toEqual({ state: "none" })
    })

    it("transient MP error leaves no incident", async () => {
      const { cartId, mpOrderId } = await cartWithSession()
      fake.approve(mpOrderId)
      fake.fail("GET", 503)

      await expect(
        reconcileMercadoPagoOrder(getContainer(), mpOrderId)
      ).rejects.toMatchObject({ name: "MercadoPagoError", transient: true })

      expect(await orderIdOf(cartId)).toBeUndefined()
      const cart = await cartRecord(cartId)
      expect(cart.metadata?.payment_received).toBeUndefined()
    })

    it("job reconciles missed webhook", async () => {
      const { cartId, mpOrderId } = await cartWithSession()
      fake.approve(mpOrderId)

      await reconcileMercadoPagoJob(getContainer())

      expect(await orderIdOf(cartId)).toBeDefined()
      expect(fake.moneyCalls()).toEqual([])
    })

    it("admin cancel refunds in MP", async () => {
      const { mpOrderId } = await cartWithSession()
      fake.approve(mpOrderId)
      const outcome = await reconcileMercadoPagoOrder(getContainer(), mpOrderId)
      expect(outcome.kind).toBe("placed")

      const res = await post(
        `/admin/orders/${outcome.order_id}/cancel`,
        {},
        fixture.admin
      )

      expect(res.status).toBe(200)
      const refunds = fake.refunds()
      expect(refunds).toHaveLength(1)
      expect(refunds[0].path).toBe(`/v1/orders/${mpOrderId}/refund`)
      // Sem `transactions`: estorno total.
      expect(refunds[0].body).toBeUndefined()
      expect(fake.calls.filter((c) => c.path.endsWith("/cancel"))).toEqual([])
    })

    it("failed completion refunds nothing, and a repeated webhook still places the order", async () => {
      const { cartId, collectionId, mpOrderId } = await cartWithSession()
      fake.approve(mpOrderId)
      // Falha depois da autorização: o core cancela o Payment na compensação.
      const locking = getContainer().resolve(Modules.LOCKING)
      const release = locking.release.bind(locking)
      let failed = false
      jest
        .spyOn(locking, "release")
        .mockImplementation(async (keys: any, args?: any) => {
          if (!failed && !args?.ownerId && [keys].flat().includes(cartId)) {
            failed = true
            throw new Error("falha forçada no fim da conclusão")
          }
          return release(keys, args)
        })

      const first = await reconcileMercadoPagoOrder(getContainer(), mpOrderId)

      expect(failed).toBe(true)
      expect(first.kind).toBe("unplaced")
      expect(await orderIdOf(cartId)).toBeUndefined()
      const [stale] = await sessions(collectionId)
      expect(stale.payment?.canceled_at).toBeTruthy()
      expect(fake.moneyCalls()).toEqual([])

      // O carrinho foi para "Pagamentos sem pedido": o job não tenta de novo a
      // cada rodada. A nova tentativa vem do webhook repetido (ou do dono), e
      // adota a Order numa sessão nova, porque o Payment da antiga foi cancelado.
      await reconcileMercadoPagoJob(getContainer())
      expect(await orderIdOf(cartId)).toBeUndefined()
      expect((await cartRecord(cartId)).metadata?.payment_received).toBeTruthy()

      await deliver(mpOrderId, signedWebhookHeaders(SECRET, mpOrderId))

      const orderId = await orderIdOf(cartId)
      expect(orderId).toBeDefined()
      const order = await orderPayments(orderId!)
      const live = order.payment_collections
        .flatMap((pc: any) => pc.payments)
        .filter((p: any) => !p.canceled_at)
      expect(live).toHaveLength(1)
      expect(live[0].captured_at).toBeTruthy()
      expect(fake.moneyCalls()).toEqual([])
    })

    it("completion failing before authorization refunds nothing", async () => {
      const { cartId, mpOrderId } = await cartWithSession()
      fake.approve(mpOrderId)
      // Comprador inválido gravado direto: a validação da conclusão recusa.
      await getContainer()
        .resolve(Modules.CART)
        .updateCarts(cartId, { metadata: { buyer: { ...BUYER, document: "1" } } })

      const outcome = await reconcileMercadoPagoOrder(getContainer(), mpOrderId)

      expect(outcome.kind).toBe("unplaced")
      expect(await orderIdOf(cartId)).toBeUndefined()
      expect(fake.moneyCalls()).toEqual([])
    })

    it("an Order of another cart is not acted on", async () => {
      const a = await cartWithSession()
      const b = await cartWithSession()
      fake.approve(a.mpOrderId)

      const outcome = await reconcileMercadoPagoOrder(getContainer(), a.mpOrderId, b.cartId)

      expect(outcome.kind).toBe("ignored")
      expect(await orderIdOf(a.cartId)).toBeUndefined()
      expect(await orderIdOf(b.cartId)).toBeUndefined()
    })

    it("the job records a capture that failed after placing", async () => {
      const { cartId, mpOrderId } = await cartWithSession()
      fake.approve(mpOrderId)
      jest
        .spyOn(getContainer().resolve(Modules.PAYMENT), "capturePayment")
        .mockRejectedValueOnce(new Error("falha forçada na captura"))

      const outcome = await reconcileMercadoPagoOrder(getContainer(), mpOrderId)

      expect(outcome.kind).toBe("placed")
      const before = await orderPayments(outcome.order_id!)
      expect(before.payment_collections[0].payments[0].captured_at).toBeFalsy()

      await reconcileMercadoPagoJob(getContainer())

      const after = await orderPayments((await orderIdOf(cartId))!)
      expect(after.payment_collections[0].payments[0].captured_at).toBeTruthy()
      expect(await allOrders()).toHaveLength(1)
      expect(fake.moneyCalls()).toEqual([])
    })

    it("a public session_id cannot reach another cart's Order", async () => {
      const other = await cartWithSession()
      fake.approve(other.mpOrderId)
      const [otherSession] = await sessions(other.collectionId)
      const { cartId, collectionId } = await prepareCart()

      const res = await startSession(collectionId, { session_id: otherSession.id })

      expect(res.status).toBe(200)
      const [session] = await sessions(collectionId)
      expect(session.data.mp_order_id).not.toBe(other.mpOrderId)
      expect(session.data.session_id).toBeUndefined()
      expect(fake.orders.get(session.data.mp_order_id)!.external_reference).toBe(cartId)
      // A Order desta sessão não está paga: o carrinho não conclui.
      const complete = await post(`/store/carts/${cartId}/complete`, {})
      expect(complete.data.type).not.toBe("order")
      expect(await orderIdOf(cartId)).toBeUndefined()
    })

    it("the Store API cannot adopt a paid Order", async () => {
      const { cartId, collectionId } = await prepareCart()
      const cart = await cartRecord(cartId)
      const paid = fake.add(cartId, (Number(cart.total)).toFixed(2))
      fake.approve(paid.id)

      const res = await startSession(collectionId, {
        mp_order_id: paid.id,
        adopt_token: adoptionToken(SECRET, paid.id, cartId),
        cart_id: "cart_outro",
        email: "outro@example.com",
      })

      expect(res.status).toBe(200)
      const [session] = await sessions(collectionId)
      expect(session.data.mp_order_id).not.toBe(paid.id)
      expect(session.data.cart_id).toBe(cartId)
      expect(session.data.adopt_token).toBeUndefined()
      const created = fake.calls.filter(
        (c) => c.method === "POST" && c.path === "/v1/orders"
      )
      expect(created).toHaveLength(1)
      expect((created[0].body as any).external_reference).toBe(cartId)
      expect((created[0].body as any).payer.email).toBe("comprador@example.com")
    })
  },
})
