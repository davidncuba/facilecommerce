import { medusaIntegrationTestRunner, TestEventUtils } from "@medusajs/test-utils"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { RECEBIDO } from "../../src/lib/mercadopago/flags"
import { reconcileMercadoPagoOrder } from "../../src/lib/mercadopago/reconcile"
import { MERCADOPAGO_PROVIDER_ID } from "../../src/modules/mercadopago-payment"
import { PAYMENT_INCIDENTS_MODULE } from "../../src/modules/payment-incidents"
import type PaymentIncidentsModuleService from "../../src/modules/payment-incidents/service"
import { runReconcileMercadoPago as reconcileMercadoPagoJob } from "../../src/jobs/reconcile-mercadopago"
import { loadStoreProfile } from "../../src/lib/store-profile"
import { FakeMercadoPago, signedWebhookHeaders } from "../helpers/fake-mercadopago"
import { simulateMelhorEnvio } from "../helpers/fake-melhorenvio"
import { setupWholesaleFixture } from "../helpers/wholesale"

jest.setTimeout(120_000)
const profile = loadStoreProfile(`${__dirname}/../../../../stores/yespack/profile.json`)

const SECRET = process.env.MERCADOPAGO_WEBHOOK_SECRET!
const WEBHOOK = "/hooks/payment/mercadopago_mercadopago"
const QUANTITY = 4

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
      simulateMelhorEnvio()
      fixture = await setupWholesaleFixture(getContainer(), profile)
      const container = getContainer()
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

    const query = () => getContainer().resolve(ContainerRegistrationKeys.QUERY)
    const incidents = () =>
      getContainer().resolve<PaymentIncidentsModuleService>(PAYMENT_INCIDENTS_MODULE)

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
        quantity: QUANTITY,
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

    const startSession = (collectionId: string) =>
      post(`/store/payment-collections/${collectionId}/payment-sessions`, {
        provider_id: MERCADOPAGO_PROVIDER_ID,
      })

    /** Carrinho com a sessão do MP iniciada pela Store API. */
    const cartWithSession = async () => {
      const cart = await prepareCart()
      const res = await startSession(cart.collectionId)
      expect(res.status).toBe(200)
      const { data } = await query().graph({
        entity: "payment_session",
        fields: ["data"],
        filters: { payment_collection_id: cart.collectionId },
      })
      return { ...cart, mpOrderId: (data[0] as any).data.mp_order_id as string }
    }

    const cartRecord = async (cartId: string) => {
      const {
        data: [cart],
      } = await query().graph({
        entity: "cart",
        fields: ["id", "total", "metadata"],
        filters: { id: cartId },
      })
      return cart as any
    }

    const cents = (value: unknown) => Math.round(Number(value) * 100)

    const flagsOf = async (orderId: string) => {
      const {
        data: [order],
      } = await query().graph({
        entity: "order",
        fields: ["metadata"],
        filters: { id: orderId },
      })
      return ((order as any).metadata?.payment_flags ?? []) as any[]
    }

    const allOrders = () => getContainer().resolve(Modules.ORDER).listOrders({})

    const placeApproved = async (mpOrderId: string) => {
      fake.approve(mpOrderId)
      const outcome = await reconcileMercadoPagoOrder(getContainer(), mpOrderId)
      expect(outcome.kind).toBe("placed")
      return outcome.order_id!
    }

    const breakBuyer = (cartId: string, metadata: Record<string, unknown> = {}) =>
      getContainer()
        .resolve(Modules.CART)
        .updateCarts(cartId, { metadata: { ...metadata, buyer: { ...BUYER, document: "1" } } })

    /** Manda o webhook assinado e espera os subscribers. */
    const deliver = async (mpOrderId: string) => {
      const done = TestEventUtils.waitSubscribersExecution(
        "payment.webhook_received",
        getContainer().resolve(Modules.EVENT_BUS)
      )
      const res = await api
        .post(
          WEBHOOK,
          { type: "order", action: "order.updated", data: { id: mpOrderId } },
          { headers: signedWebhookHeaders(SECRET, mpOrderId) }
        )
        .catch((e: any) => e.response)
      expect(res.status).toBe(200)
      await done
    }

    /** A variante do carrinho passa a controlar estoque, com `stocked` unidades. */
    const stockVariant = async (stocked: number) => {
      const container = getContainer()
      const {
        data: [channelLocation],
      } = await query().graph({
        entity: "sales_channel_locations",
        fields: ["stock_location_id"],
        filters: { sales_channel_id: fixture.salesChannelId },
      })
      const locationId = (channelLocation as any).stock_location_id as string
      const inventory = container.resolve(Modules.INVENTORY)
      const item = await inventory.createInventoryItems({ sku: "FIC-CAIXA-1" })
      await inventory.createInventoryLevels([
        { inventory_item_id: item.id, location_id: locationId, stocked_quantity: stocked },
      ])
      await container.resolve(ContainerRegistrationKeys.LINK).create({
        [Modules.PRODUCT]: { variant_id: fixture.variantId },
        [Modules.INVENTORY]: { inventory_item_id: item.id },
      })
      await container.resolve(Modules.PRODUCT).updateProductVariants(fixture.variantId, {
        manage_inventory: true,
        sku: "FIC-CAIXA-1",
      })
      const setStock = (quantity: number) =>
        inventory.updateInventoryLevels([
          { inventory_item_id: item.id, location_id: locationId, stocked_quantity: quantity },
        ])
      const level = async () => {
        const [row] = await inventory.listInventoryLevels({
          inventory_item_id: item.id,
          location_id: locationId,
        })
        return Number(row.stocked_quantity) - Number(row.reserved_quantity)
      }
      return { setStock, level, itemId: item.id, locationId }
    }

    const allowBackorder = async () => {
      const variant = await getContainer()
        .resolve(Modules.PRODUCT)
        .retrieveProductVariant(fixture.variantId)
      return variant.allow_backorder
    }

    it("a Order leva o comprador do carrinho, a descrição e a marca da loja", async () => {
      const { cartId, collectionId } = await cartWithSession()

      // A Store API serve a sessão a quem tem o id do carrinho: o comprador
      // vai ao MP, mas não fica gravado nela.
      const { data: sessions } = await query().graph({
        entity: "payment_session",
        fields: ["data"],
        filters: { payment_collection_id: collectionId },
      })
      expect(JSON.stringify(sessions)).not.toContain(BUYER.document)
      expect((sessions[0] as any).data.payer).toBeUndefined()

      const created = fake.calls.filter((c) => c.method === "POST" && c.path === "/v1/orders")
      expect(created).toHaveLength(1)
      const body = created[0].body as any
      expect(body.external_reference).toBe(cartId)
      expect(body.payer).toEqual({
        email: "comprador@example.com",
        first_name: "[FICTÍCIO]",
        last_name: "Maria",
        identification: { type: "CPF", number: "52998224725" },
        phone: { area_code: "11", number: "999999999" },
      })
      expect(body.items).toHaveLength(1)
      expect(body.items[0]).toMatchObject({
        quantity: 1,
        category_id: "others",
        title: "Pedido Yespack",
        description: expect.stringMatching(new RegExp(`^${QUANTITY}x `)),
      })
      expect(body.items[0].unit_price).toBe(body.total_amount)
      expect(body.config.statement_descriptor).toBe("YESPACK")
      expect(body.config.online.transaction_security).toEqual({
        validation: "on_fraud_risk",
        liability_shift: "required",
      })
      // Carrinho de convidado: sem data de cadastro.
      expect(body.additional_info).toBeUndefined()
    })

    it("divergent total places flagged order", async () => {
      const { cartId } = await prepareCart()
      const cartCents = cents((await cartRecord(cartId)).total)
      const paid = fake.add(cartId, ((cartCents - 1000) / 100).toFixed(2))
      fake.approve(paid.id)

      const outcome = await reconcileMercadoPagoOrder(getContainer(), paid.id)

      expect(outcome.kind).toBe("placed")
      const flags = await flagsOf(outcome.order_id!)
      expect(flags).toEqual([
        {
          type: "total_divergente",
          mp_order_id: paid.id,
          detail: { paid_cents: cartCents - 1000, cart_cents: cartCents },
          at: expect.any(String),
        },
      ])
      expect(fake.refunds()).toEqual([])
    })

    it("interest is not divergence", async () => {
      const { cartId, mpOrderId } = await cartWithSession()
      const total = cents((await cartRecord(cartId)).total)
      const order = fake.approve(mpOrderId)
      const withInterest = ((total + 1234) / 100).toFixed(2)
      order.total_paid_amount = withInterest
      order.transactions!.payments![0].paid_amount = withInterest

      const outcome = await reconcileMercadoPagoOrder(getContainer(), mpOrderId)

      expect(outcome.kind).toBe("placed")
      expect(await flagsOf(outcome.order_id!)).toEqual([])
    })

    it("out of stock places flagged order", async () => {
      const stock = await stockVariant(10)
      const { mpOrderId } = await cartWithSession()
      await stock.setStock(0)

      const orderId = await placeApproved(mpOrderId)

      expect(await flagsOf(orderId)).toEqual([
        {
          type: "acima_do_estoque",
          mp_order_id: mpOrderId,
          detail: {
            items: [
              {
                variant_id: fixture.variantId,
                sku: "FIC-CAIXA-1",
                quantity: QUANTITY,
                available: 0,
              },
            ],
          },
          at: expect.any(String),
        },
      ])
      expect(await stock.level()).toBe(-QUANTITY)
      expect(await allowBackorder()).toBe(false)
      // A vitrine continua parando de vender sem estoque.
      const { cart: other } = await ok("/store/carts", { region_id: fixture.regionId })
      const add = await post(`/store/carts/${other.id}/line-items`, {
        variant_id: fixture.variantId,
        quantity: 1,
      })
      expect(add.status).not.toBe(200)
      expect(fake.moneyCalls()).toEqual([])
    })

    it("out of stock turns backorder off when completion fails", async () => {
      const stock = await stockVariant(10)
      const { cartId, mpOrderId } = await cartWithSession()
      await stock.setStock(0)
      await breakBuyer(cartId)
      fake.approve(mpOrderId)

      const outcome = await reconcileMercadoPagoOrder(getContainer(), mpOrderId)

      expect(outcome.kind).toBe("unplaced")
      expect(await allowBackorder()).toBe(false)
      expect(await stock.level()).toBe(0)
    })

    it("enough stock gets no flag and keeps backorder off", async () => {
      const stock = await stockVariant(10)
      const { mpOrderId } = await cartWithSession()

      const orderId = await placeApproved(mpOrderId)

      expect(await flagsOf(orderId)).toEqual([])
      expect(await stock.level()).toBe(10 - QUANTITY)
      expect(await allowBackorder()).toBe(false)
    })

    it("double payment flags existing order", async () => {
      const { cartId, mpOrderId } = await cartWithSession()
      const orderId = await placeApproved(mpOrderId)
      const second = fake.add(cartId, Number((await cartRecord(cartId)).total).toFixed(2))
      fake.approve(second.id)

      const outcome = await reconcileMercadoPagoOrder(getContainer(), second.id)
      await reconcileMercadoPagoOrder(getContainer(), second.id)

      expect(outcome).toEqual({ kind: "double_payment", order_id: orderId })
      expect(await allOrders()).toHaveLength(1)
      const flags = await flagsOf(orderId)
      expect(flags).toEqual([
        {
          type: "pagamento_em_dobro",
          mp_order_id: second.id,
          detail: { paid_cents: cents(second.total_amount) },
          at: expect.any(String),
        },
      ])
      expect(fake.refunds()).toEqual([])
    })

    it("unexpected error records unplaced payment", async () => {
      const { cartId, mpOrderId } = await cartWithSession()
      const total = (await cartRecord(cartId)).total
      fake.approve(mpOrderId)
      await breakBuyer(cartId)

      const first = await reconcileMercadoPagoOrder(getContainer(), mpOrderId)
      const again = await reconcileMercadoPagoOrder(getContainer(), mpOrderId)

      expect(first.kind).toBe("unplaced")
      expect(again.kind).toBe("unplaced")
      const rows = await incidents().listUnplacedPayments({ cart_id: cartId })
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({
        mp_order_id: mpOrderId,
        cart_id: cartId,
        resolved_at: null,
      })
      expect(Number(rows[0].amount)).toBe(Number(total))
      expect(rows[0].reason).toBeTruthy()
      const cart = await cartRecord(cartId)
      expect(cart.metadata.payment_received).toEqual({
        mp_order_id: mpOrderId,
        at: expect.any(String),
      })
      expect(fake.refunds()).toEqual([])
      expect(fake.moneyCalls()).toEqual([])
    })

    it("received cart refuses new payment session", async () => {
      const { cartId, collectionId, mpOrderId } = await cartWithSession()
      fake.approve(mpOrderId)
      await breakBuyer(cartId)
      expect((await reconcileMercadoPagoOrder(getContainer(), mpOrderId)).kind).toBe(
        "unplaced"
      )
      const created = fake.calls.filter((c) => c.method === "POST").length

      const res = await startSession(collectionId)

      expect(res.status).toBe(409)
      expect(res.data.message).toBe(RECEBIDO)
      expect(fake.calls.filter((c) => c.method === "POST")).toHaveLength(created)
    })

    it("the job retries a received cart slowly", async () => {
      const { cartId, mpOrderId } = await cartWithSession()
      fake.approve(mpOrderId)
      await breakBuyer(cartId)
      expect((await reconcileMercadoPagoOrder(getContainer(), mpOrderId)).kind).toBe(
        "unplaced"
      )
      fake.calls.length = 0

      // O registro conta como tentativa: a próxima só depois de 30 min.
      await reconcileMercadoPagoJob(getContainer())
      expect(fake.calls).toEqual([])

      // O defeito some (o dono corrige o comprador) e passa meia hora.
      const { metadata } = await cartRecord(cartId)
      await getContainer()
        .resolve(Modules.CART)
        .updateCarts(cartId, { metadata: { ...metadata, buyer: BUYER } })
      const [row] = await incidents().listUnplacedPayments({ cart_id: cartId })
      await incidents().updateUnplacedPayments({
        id: row.id,
        last_attempt_at: new Date(Date.now() - 31 * 60 * 1000),
      })

      await reconcileMercadoPagoJob(getContainer())

      const orderId = (await allOrders())[0]?.id
      expect(orderId).toBeDefined()
      const [resolved] = await incidents().listUnplacedPayments({ cart_id: cartId })
      expect(resolved.resolved_at).toBeTruthy()
      expect((await cartRecord(cartId)).metadata.payment_received).toBeNull()
      expect(fake.moneyCalls()).toEqual([])
    })

    it("a later order resolves the incident and unblocks the cart", async () => {
      const { cartId, mpOrderId } = await cartWithSession()
      fake.approve(mpOrderId)
      await breakBuyer(cartId)
      await reconcileMercadoPagoOrder(getContainer(), mpOrderId)
      // O dono corrige o comprador e o webhook chega de novo.
      const { metadata } = await cartRecord(cartId)
      await getContainer()
        .resolve(Modules.CART)
        .updateCarts(cartId, { metadata: { ...metadata, buyer: BUYER } })

      const outcome = await reconcileMercadoPagoOrder(getContainer(), mpOrderId)

      expect(outcome.kind).toBe("placed")
      const [row] = await incidents().listUnplacedPayments({ cart_id: cartId })
      expect(row.resolved_at).toBeTruthy()
      const cart = await cartRecord(cartId)
      expect(cart.metadata.payment_received).toBeNull()
      expect(fake.moneyCalls()).toEqual([])
    })

    it("transient error during authorization records nothing", async () => {
      const { cartId, mpOrderId } = await cartWithSession()
      fake.approve(mpOrderId)
      // A primeira consulta passa; a da autorização e a seguinte não.
      fake.fail("GET", 503, 2, 1)

      await expect(
        reconcileMercadoPagoOrder(getContainer(), mpOrderId)
      ).rejects.toMatchObject({ name: "MercadoPagoError", transient: true })

      expect(await incidents().listUnplacedPayments({ cart_id: cartId })).toEqual([])
      expect((await cartRecord(cartId)).metadata?.payment_received).toBeUndefined()
      // O MP voltou: a próxima tentativa cria o pedido.
      const outcome = await reconcileMercadoPagoOrder(getContainer(), mpOrderId)
      expect(outcome.kind).toBe("placed")
      expect(fake.moneyCalls()).toEqual([])
    })

    it("stock taken between the check and completion still places a flagged order", async () => {
      const stock = await stockVariant(10)
      const { cartId, mpOrderId } = await cartWithSession()
      fake.approve(mpOrderId)
      // Outro pedido reserva todo o saldo depois da conferência deste.
      const inventory = getContainer().resolve(Modules.INVENTORY)
      const reserve = inventory.createReservationItems.bind(inventory) as (
        data: any
      ) => Promise<any>
      jest
        .spyOn(inventory, "createReservationItems")
        .mockImplementationOnce(async (data: any) => {
          await reserve([
            { inventory_item_id: stock.itemId, location_id: stock.locationId, quantity: 10 },
          ])
          return reserve(data)
        })

      const outcome = await reconcileMercadoPagoOrder(getContainer(), mpOrderId)

      expect(outcome.kind).toBe("placed")
      expect(await flagsOf(outcome.order_id!)).toEqual([
        expect.objectContaining({
          type: "acima_do_estoque",
          detail: {
            items: [
              { variant_id: fixture.variantId, sku: "FIC-CAIXA-1", quantity: QUANTITY, available: 0 },
            ],
          },
        }),
      ])
      expect(await stock.level()).toBe(-QUANTITY)
      expect(await allowBackorder()).toBe(false)
      expect(await incidents().listUnplacedPayments({ cart_id: cartId })).toEqual([])
    })

    it("an order placed inside another cart's backorder window is flagged", async () => {
      const stock = await stockVariant(10)
      const { mpOrderId } = await cartWithSession()
      await stock.setStock(1)
      // Outro carrinho abriu a janela de encomenda desta variante.
      const products = getContainer().resolve(Modules.PRODUCT)
      await products.updateProductVariants(fixture.variantId, { allow_backorder: true })

      const orderId = await placeApproved(mpOrderId)
      await products.updateProductVariants(fixture.variantId, { allow_backorder: false })

      expect(await flagsOf(orderId)).toEqual([
        expect.objectContaining({
          type: "acima_do_estoque",
          mp_order_id: mpOrderId,
          detail: {
            items: [
              { variant_id: fixture.variantId, sku: "FIC-CAIXA-1", quantity: QUANTITY, available: 1 },
            ],
          },
        }),
      ])
      expect(await stock.level()).toBe(1 - QUANTITY)
    })

    it("a transient error that clears by the retry places the order", async () => {
      const { cartId, mpOrderId } = await cartWithSession()
      fake.approve(mpOrderId)
      // Só a consulta da autorização falha; a nova consulta e a retentativa passam.
      fake.fail("GET", 503, 1, 1)

      const outcome = await reconcileMercadoPagoOrder(getContainer(), mpOrderId)

      expect(outcome.kind).toBe("placed")
      expect(await incidents().listUnplacedPayments({ cart_id: cartId })).toEqual([])
      expect((await cartRecord(cartId)).metadata?.payment_received).toBeUndefined()
      expect(fake.moneyCalls()).toEqual([])
    })

    it("a partially refunded Order without an order is placed and flagged", async () => {
      const { mpOrderId } = await cartWithSession()
      const order = fake.approve(mpOrderId)
      Object.assign(order, { status: "processed", status_detail: "partially_refunded" })
      order.transactions!.refunds = [
        { id: "REF1", transaction_id: `PAY-${mpOrderId}`, amount: "1.00", status: "processed" },
      ]

      const outcome = await reconcileMercadoPagoOrder(getContainer(), mpOrderId)

      expect(outcome.kind).toBe("placed")
      expect(await flagsOf(outcome.order_id!)).toEqual([
        {
          type: "reembolso_no_mp",
          mp_order_id: mpOrderId,
          detail: { status: "partially_refunded", amount_cents: 100 },
          at: expect.any(String),
        },
      ])
      expect(fake.moneyCalls()).toEqual([])
    })

    it("the job turns off allow_backorder left on by an interrupted reconcile", async () => {
      await stockVariant(10)
      const products = getContainer().resolve(Modules.PRODUCT)
      await products.updateProductVariants(fixture.variantId, { allow_backorder: true })
      await incidents().createBackorderHolds({
        cart_id: "cart_interrompido",
        variant_id: fixture.variantId,
      })
      const error = jest.spyOn(
        getContainer().resolve(ContainerRegistrationKeys.LOGGER),
        "error"
      )

      await reconcileMercadoPagoJob(getContainer())

      expect(await allowBackorder()).toBe(false)
      expect(await incidents().listBackorderHolds({})).toEqual([])
      expect(
        error.mock.calls.some((call) => String(call[0]).includes("allow_backorder"))
      ).toBe(true)
    })

    it("panel refund and chargeback are noted", async () => {
      const { cartId, mpOrderId } = await cartWithSession()
      const total = cents((await cartRecord(cartId)).total)
      const orderId = await placeApproved(mpOrderId)
      fake.calls.length = 0
      const order = fake.orders.get(mpOrderId)!

      Object.assign(order, { status: "refunded", status_detail: "refunded" })
      order.transactions!.payments![0].status = "refunded"
      await deliver(mpOrderId)
      Object.assign(order, { status: "charged_back", status_detail: "settled" })
      await deliver(mpOrderId)
      await deliver(mpOrderId)

      expect(await flagsOf(orderId)).toEqual([
        {
          type: "reembolso_no_mp",
          mp_order_id: mpOrderId,
          detail: { status: "refunded", amount_cents: total },
          at: expect.any(String),
        },
        {
          type: "contestacao",
          mp_order_id: mpOrderId,
          detail: { status: "charged_back", amount_cents: total },
          at: expect.any(String),
        },
      ])
      expect(fake.calls.length).toBeGreaterThan(0)
      expect(fake.calls.filter((call) => call.method !== "GET")).toEqual([])
      // Nenhum refund registrado no Medusa.
      const {
        data: [placed],
      } = await query().graph({
        entity: "order",
        fields: ["payment_collections.payments.refunds.id"],
        filters: { id: orderId },
      })
      const refunds = (placed as any).payment_collections
        .flatMap((pc: any) => pc.payments)
        .flatMap((p: any) => p.refunds ?? [])
      expect(refunds).toEqual([])
    })

    const forgedFlag = (mpOrderId: string) => ({
      type: "pagamento_em_dobro",
      mp_order_id: mpOrderId,
      detail: { paid_cents: 1 },
      at: "2026-01-01T00:00:00.000Z",
    })

    const writeCartMetadata = async (cartId: string, extra: Record<string, unknown>) => {
      const { metadata } = await cartRecord(cartId)
      await getContainer()
        .resolve(Modules.CART)
        .updateCarts(cartId, { metadata: { ...metadata, ...extra } })
    }

    it("the Store API cannot write reserved cart metadata", async () => {
      const created = await post("/store/carts", {
        region_id: fixture.regionId,
        metadata: { buyer: BUYER, payment_flags: [forgedFlag("ORD_X")], payment_received: null },
      })
      expect(created.status).toBe(200)
      expect(created.data.cart.metadata).toEqual({ buyer: BUYER })

      const { cartId } = await prepareCart()
      const updated = await post(`/store/carts/${cartId}`, {
        metadata: {
          buyer: BUYER,
          payment_flags: [forgedFlag("ORD_X")],
          payment_received: { mp_order_id: "ORD_X", at: "2026-01-01T00:00:00.000Z" },
        },
      })
      expect(updated.status).toBe(200)
      const cart = await cartRecord(cartId)
      expect(cart.metadata.buyer).toEqual(BUYER)
      expect(cart.metadata).not.toHaveProperty("payment_flags")
      expect(cart.metadata).not.toHaveProperty("payment_received")
    })

    it("the Store API cannot lift the block the server set", async () => {
      const { cartId, collectionId, mpOrderId } = await cartWithSession()
      fake.approve(mpOrderId)
      await breakBuyer(cartId)
      expect((await reconcileMercadoPagoOrder(getContainer(), mpOrderId)).kind).toBe(
        "unplaced"
      )

      const res = await post(`/store/carts/${cartId}`, {
        metadata: { payment_received: null },
      })

      expect(res.status).toBe(200)
      expect((await cartRecord(cartId)).metadata.payment_received).toEqual({
        mp_order_id: mpOrderId,
        at: expect.any(String),
      })

      // `metadata: null` apagaria o metadata inteiro, bloqueio incluído.
      const wipe = await post(`/store/carts/${cartId}`, { metadata: null })
      expect(wipe.status).toBe(200)
      expect((await cartRecord(cartId)).metadata.payment_received).toEqual({
        mp_order_id: mpOrderId,
        at: expect.any(String),
      })
      expect((await startSession(collectionId)).status).toBe(409)
    })

    it("a placed order keeps only the server's flags", async () => {
      const { cartId } = await prepareCart()
      // Gravado por fora da Store API (dado anterior à proteção, por exemplo).
      await writeCartMetadata(cartId, { payment_flags: [forgedFlag("ORD_X")] })
      const cartCents = cents((await cartRecord(cartId)).total)
      const paid = fake.add(cartId, ((cartCents - 1000) / 100).toFixed(2))
      fake.approve(paid.id)

      const outcome = await reconcileMercadoPagoOrder(getContainer(), paid.id)

      expect(outcome.kind).toBe("placed")
      expect(await flagsOf(outcome.order_id!)).toEqual([
        {
          type: "total_divergente",
          mp_order_id: paid.id,
          detail: { paid_cents: cartCents - 1000, cart_cents: cartCents },
          at: expect.any(String),
        },
      ])
      expect((await cartRecord(cartId)).metadata.payment_flags).toBeNull()
    })

    it("an order placed by the Store API loses inherited flags at reconcile", async () => {
      const { cartId, mpOrderId } = await cartWithSession()
      await writeCartMetadata(cartId, { payment_flags: [forgedFlag(mpOrderId)] })
      fake.approve(mpOrderId)
      const complete = await post(`/store/carts/${cartId}/complete`, {})
      expect(complete.data.type).toBe("order")
      const orderId = complete.data.order.id as string
      expect(await flagsOf(orderId)).toHaveLength(1)

      const outcome = await reconcileMercadoPagoOrder(getContainer(), mpOrderId)

      expect(outcome).toEqual({ kind: "already_placed", order_id: orderId })
      expect(await flagsOf(orderId)).toEqual([])
      // As marcas do servidor depois disso ficam.
      const order = fake.orders.get(mpOrderId)!
      Object.assign(order, { status: "charged_back", status_detail: "settled" })
      await reconcileMercadoPagoOrder(getContainer(), mpOrderId)
      await reconcileMercadoPagoOrder(getContainer(), mpOrderId)
      expect((await flagsOf(orderId)).map((flag) => flag.type)).toEqual(["contestacao"])
    })

    it("the job alone places a paid Order whose session the core deleted", async () => {
      const { cartId, collectionId, mpOrderId } = await cartWithSession()
      const paidCents = cents((await cartRecord(cartId)).total)
      fake.approve(mpOrderId)
      // O total do carrinho muda depois do pagamento: o core apaga a sessão.
      const {
        data: [withItems],
      } = await query().graph({
        entity: "cart",
        fields: ["items.id"],
        filters: { id: cartId },
      })
      const lineId = (withItems as any).items[0].id as string
      await ok(`/store/carts/${cartId}/line-items/${lineId}`, { quantity: QUANTITY + 1 })
      const { data: left } = await query().graph({
        entity: "payment_session",
        fields: ["id"],
        filters: { payment_collection_id: collectionId },
      })
      expect(left).toEqual([])
      const cartCents = cents((await cartRecord(cartId)).total)
      expect(cartCents).not.toBe(paidCents)

      // Sem webhook: só o job.
      await reconcileMercadoPagoJob(getContainer())

      const [order] = await allOrders()
      expect(order).toBeDefined()
      expect(await flagsOf(order.id)).toEqual([
        {
          type: "total_divergente",
          mp_order_id: mpOrderId,
          detail: { paid_cents: paidCents, cart_cents: cartCents },
          at: expect.any(String),
        },
      ])
      expect(fake.moneyCalls()).toEqual([])
      const [ref] = await incidents().listMercadoPagoOrderRefs({ mp_order_id: mpOrderId })
      expect(ref.resolved_at).toBeTruthy()

      // A rodada seguinte não lê mais a Order.
      fake.calls.length = 0
      await reconcileMercadoPagoJob(getContainer())
      expect(fake.calls.filter((call) => call.path === `/v1/orders/${mpOrderId}`)).toEqual([])
      expect(await allOrders()).toHaveLength(1)
    })

    it("an unplaced payment of another Order becomes a double payment flag", async () => {
      const { cartId, mpOrderId: first } = await cartWithSession()
      const total = (await cartRecord(cartId)).total
      fake.approve(first)
      await breakBuyer(cartId)
      expect((await reconcileMercadoPagoOrder(getContainer(), first)).kind).toBe("unplaced")
      // Uma segunda Order do mesmo carrinho (outra aba) é paga depois.
      const { metadata } = await cartRecord(cartId)
      await getContainer()
        .resolve(Modules.CART)
        .updateCarts(cartId, { metadata: { ...metadata, buyer: BUYER } })
      const second = fake.add(cartId, Number(total).toFixed(2))
      fake.approve(second.id)

      const outcome = await reconcileMercadoPagoOrder(getContainer(), second.id)

      expect(outcome.kind).toBe("placed")
      expect(await flagsOf(outcome.order_id!)).toEqual([
        {
          type: "pagamento_em_dobro",
          mp_order_id: first,
          detail: { paid_cents: cents(total) },
          at: expect.any(String),
        },
      ])
      const [row] = await incidents().listUnplacedPayments({ mp_order_id: first })
      expect(row.resolved_at).toBeTruthy()
      expect(fake.moneyCalls()).toEqual([])
    })

    it("an unplaced payment of an Order no longer paid stays open", async () => {
      const { cartId, mpOrderId: first } = await cartWithSession()
      const total = (await cartRecord(cartId)).total
      fake.approve(first)
      await breakBuyer(cartId)
      await reconcileMercadoPagoOrder(getContainer(), first)
      // Estornada no painel antes de a segunda Order virar pedido.
      Object.assign(fake.orders.get(first)!, { status: "refunded", status_detail: "refunded" })
      const { metadata } = await cartRecord(cartId)
      await getContainer()
        .resolve(Modules.CART)
        .updateCarts(cartId, { metadata: { ...metadata, buyer: BUYER } })
      const second = fake.add(cartId, Number(total).toFixed(2))
      fake.approve(second.id)

      const outcome = await reconcileMercadoPagoOrder(getContainer(), second.id)

      expect(outcome.kind).toBe("placed")
      expect(await flagsOf(outcome.order_id!)).toEqual([])
      const [row] = await incidents().listUnplacedPayments({ mp_order_id: first })
      expect(row.resolved_at).toBeNull()
    })

    const orderPaymentId = async (orderId: string) => {
      const {
        data: [order],
      } = await query().graph({
        entity: "order",
        fields: ["payment_collections.payments.id", "payment_collections.payments.canceled_at"],
        filters: { id: orderId },
      })
      return (order as any).payment_collections
        .flatMap((pc: any) => pc.payments)
        .find((p: any) => !p.canceled_at).id as string
    }

    it("an admin cancel adds no panel refund flag", async () => {
      const { mpOrderId } = await cartWithSession()
      const orderId = await placeApproved(mpOrderId)

      const res = await post(`/admin/orders/${orderId}/cancel`, {}, fixture.admin)
      expect(res.status).toBe(200)
      expect(fake.refunds()).toHaveLength(1)
      expect(fake.orders.get(mpOrderId)!.status).toBe("refunded")
      // O MP avisa do estorno que o admin pediu.
      await deliver(mpOrderId)
      await deliver(mpOrderId)

      expect(await flagsOf(orderId)).toEqual([])
      expect(fake.refunds()).toHaveLength(1)
    })

    it("a panel refund on top of an admin partial refund flags only the difference", async () => {
      const { mpOrderId } = await cartWithSession()
      const orderId = await placeApproved(mpOrderId)
      const paymentId = await orderPaymentId(orderId)

      const res = await post(
        `/admin/payments/${paymentId}/refund`,
        { amount: 5 },
        fixture.admin
      )
      expect(res.status).toBe(200)
      expect(fake.refunds()).toHaveLength(1)
      await deliver(mpOrderId)
      expect(await flagsOf(orderId)).toEqual([])

      // O dono devolve mais R$ 2,50 pelo painel do MP.
      const order = fake.orders.get(mpOrderId)!
      order.transactions!.refunds!.push({
        id: "REF-PAINEL",
        transaction_id: `PAY-${mpOrderId}`,
        amount: "2.50",
        status: "processed",
      })
      await deliver(mpOrderId)
      await deliver(mpOrderId)

      expect(await flagsOf(orderId)).toEqual([
        {
          type: "reembolso_no_mp",
          mp_order_id: mpOrderId,
          detail: { status: "partially_refunded", amount_cents: 250 },
          at: expect.any(String),
        },
      ])
      expect(fake.refunds()).toHaveLength(1)
    })

    it("a chargeback after an admin refund is always flagged", async () => {
      const { mpOrderId } = await cartWithSession()
      const orderId = await placeApproved(mpOrderId)
      const paymentId = await orderPaymentId(orderId)
      await post(`/admin/payments/${paymentId}/refund`, { amount: 5 }, fixture.admin)
      const order = fake.orders.get(mpOrderId)!

      Object.assign(order, { status: "charged_back", status_detail: "settled" })
      await deliver(mpOrderId)

      expect((await flagsOf(orderId)).map((flag) => flag.type)).toEqual(["contestacao"])
    })
  },
})
