import { BigNumber } from "@medusajs/framework/utils"
import { adoptionToken } from "../../../lib/mercadopago/adoption"
import { MercadoPagoError, type MercadoPagoClient } from "../../../lib/mercadopago/client"
import type { MpCreateOrderBody, MpOrder } from "../../../lib/mercadopago/types"
import MercadoPagoPaymentProviderService from "../service"

const order = (extra: Partial<MpOrder> = {}): MpOrder => ({
  id: "ORD1",
  status: "created",
  status_detail: "created",
  external_reference: "cart_1",
  total_amount: "123.40",
  checkout_url: "https://mp/checkout/ORD1",
  ...extra,
})

const approved = (extra: Partial<MpOrder> = {}) =>
  order({
    status: "processed",
    status_detail: "accredited",
    transactions: {
      payments: [
        { id: "PAY0", amount: "50.00", status: "failed", status_detail: "rejected" },
        { id: "PAY1", amount: "123.40", status: "processed", status_detail: "accredited" },
      ],
    },
    ...extra,
  })

const SECRET = "test-only-secret"

function setup(current: MpOrder = order(), cradle: Record<string, unknown> = {}) {
  const client = {
    createOrder: jest.fn(async (body: MpCreateOrderBody, _key: string) =>
      order({ id: "ORD_NEW", total_amount: body.total_amount })
    ),
    getOrder: jest.fn(async () => current),
    cancelOrder: jest.fn(async () => order({ status: "canceled" })),
    refundOrder: jest.fn(async () => order({ status: "refunded" })),
  } satisfies MercadoPagoClient
  const provider = new MercadoPagoPaymentProviderService(
    cradle,
    {
      accessToken: "test-only",
      webhookSecret: SECRET,
      storeUrl: "http://localhost:8100",
      brand: { itemTitle: "Pedido Loja", categoryId: "others", statementDescriptor: "LOJA" },
      client,
    }
  )
  return { client, provider }
}

const initiate = (data: Record<string, unknown>, extra = {}) => ({
  amount: new BigNumber("123.4"),
  currency_code: "brl",
  data,
  context: {},
  ...extra,
})

const sessionData = {
  mp_order_id: "ORD1",
  checkout_url: "https://mp/checkout/ORD1",
  amount: "123.40",
  cart_id: "cart_1",
  email: "a@b.com",
}

describe("initiatePayment", () => {
  it("leva o comprador, a descrição e a marca da loja; descarta o que não tem formato", async () => {
    const { client, provider } = setup()

    await provider.initiatePayment(
      initiate({
        email: "a@b.com",
        cart_id: "cart_1",
        payer: {
          first_name: "Maria",
          identification: { type: "CPF", number: "52998224725" },
          phone: { area_code: "14", number: "x" },
        },
        item_description: "2x Caixa",
      })
    )

    const body = client.createOrder.mock.calls[0][0]
    expect(body.payer).toEqual({
      email: "a@b.com",
      first_name: "Maria",
      identification: { type: "CPF", number: "52998224725" },
    })
    expect(body.items[0]).toMatchObject({ title: "Pedido Loja", description: "2x Caixa" })
    expect(body.config.statement_descriptor).toBe("LOJA")
  })

  it("não grava o comprador na sessão: a Store API a serve", async () => {
    const { provider } = setup()

    const result = await provider.initiatePayment(
      initiate({
        email: "a@b.com",
        cart_id: "cart_1",
        payer: { first_name: "Maria", identification: { type: "CPF", number: "52998224725" } },
        item_description: "2x Caixa",
        registration_date: "2026-12-01T10:00:00.000Z",
      })
    )

    expect(result.data).toMatchObject({
      payer: undefined,
      item_description: undefined,
      registration_date: undefined,
    })
    expect(JSON.stringify(result.data)).not.toContain("52998224725")
  })

  it("com 400, tenta uma vez sem os dados do comprador, mantendo 3DS e fatura", async () => {
    const { client, provider } = setup()
    const error = jest.fn()
    ;(provider as any).logger_ = { warn: jest.fn(), error }
    client.createOrder.mockRejectedValueOnce(
      new MercadoPagoError({ status: 400, code: "invalid_identification", transient: false })
    )

    const result = await provider.initiatePayment(
      initiate({
        email: "a@b.com",
        cart_id: "cart_1",
        session_id: "payses_1",
        payer: { first_name: "Maria", identification: { type: "CPF", number: "52998224725" } },
        item_description: "2x Caixa",
      })
    )

    expect(result.id).toBe("ORD_NEW")
    expect(client.createOrder).toHaveBeenCalledTimes(2)
    const [[full, key1], [plain, key2]] = client.createOrder.mock.calls
    expect(full.payer.first_name).toBe("Maria")
    expect(plain.payer).toEqual({ email: "a@b.com" })
    expect(plain.items).toEqual([
      { title: "Pedido Loja", quantity: 1, unit_price: "123.40", category_id: "others" },
    ])
    expect(plain.config.statement_descriptor).toBe("LOJA")
    expect(plain.config.online.transaction_security).toEqual({
      validation: "on_fraud_risk",
      liability_shift: "required",
    })
    expect(key2).not.toBe(key1)
    expect(error.mock.calls[0][0]).toContain("invalid_identification")
    expect(error.mock.calls[0][0]).not.toContain("52998224725")
  })

  it.each([
    ["erro 500", new MercadoPagoError({ status: 500, transient: true })],
    ["erro sem resposta", new Error("rede")],
  ])("%s na Order não tenta de novo", async (_label, failure) => {
    const { client, provider } = setup()
    client.createOrder.mockRejectedValueOnce(failure)

    await expect(
      provider.initiatePayment(initiate({ email: "a@b.com", cart_id: "cart_1" }))
    ).rejects.toBe(failure)
    expect(client.createOrder).toHaveBeenCalledTimes(1)
  })

  it("creates order with session data", async () => {
    const { client, provider } = setup()

    const result = await provider.initiatePayment(
      initiate({ email: "a@b.com", cart_id: "cart_1", session_id: "payses_1" })
    )

    expect(client.createOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        external_reference: "cart_1",
        total_amount: "123.40",
        payer: { email: "a@b.com" },
      }),
      "cart_1:payses_1"
    )
    expect(result).toEqual({
      id: "ORD_NEW",
      data: {
        mp_order_id: "ORD_NEW",
        checkout_url: "https://mp/checkout/ORD1",
        amount: "123.40",
        cart_id: "cart_1",
      },
    })
  })

  const adoption = (cartId: string, token?: string) =>
    initiate({
      email: "a@b.com",
      cart_id: cartId,
      mp_order_id: "ORD1",
      adopt_token: token,
    })

  it("adopts existing order with a valid token, without keeping the token", async () => {
    const { client, provider } = setup(approved())

    const result = await provider.initiatePayment(
      adoption("cart_1", adoptionToken(SECRET, "ORD1", "cart_1"))
    )

    expect(client.getOrder).toHaveBeenCalledWith("ORD1")
    expect(client.createOrder).not.toHaveBeenCalled()
    expect(result.id).toBe("ORD1")
    expect(result.data).toMatchObject({ mp_order_id: "ORD1", amount: "123.40" })
    // O módulo mescla a entrada com a saída: a chave precisa sobrescrever.
    expect(result.data).toHaveProperty("adopt_token", undefined)
  })

  it.each([
    ["missing", undefined],
    ["wrong", "0".repeat(64)],
    ["for another cart", adoptionToken(SECRET, "ORD1", "cart_2")],
  ])("refuses adoption with a %s token without calling MP", async (_, token) => {
    const { client, provider } = setup(approved())

    await expect(
      provider.initiatePayment(adoption("cart_1", token))
    ).rejects.toMatchObject({ type: "not_allowed" })
    expect(client.getOrder).not.toHaveBeenCalled()
    expect(client.createOrder).not.toHaveBeenCalled()
  })

  it("does not adopt the order of another cart, even with a valid token", async () => {
    const { client, provider } = setup(approved())

    await expect(
      provider.initiatePayment(
        adoption("cart_2", adoptionToken(SECRET, "ORD1", "cart_2"))
      )
    ).rejects.toMatchObject({ type: "not_allowed" })
    expect(client.createOrder).not.toHaveBeenCalled()
  })

  it("rejects non-BRL", async () => {
    const { client, provider } = setup()

    await expect(
      provider.initiatePayment(
        initiate({ email: "a@b.com", cart_id: "cart_1" }, { currency_code: "usd" })
      )
    ).rejects.toThrow(/BRL/)
    expect(client.createOrder).not.toHaveBeenCalled()
  })

  it.each([
    [{ cart_id: "cart_1" }],
    [{ email: "a@b.com" }],
  ])("requires email and cart_id (%j)", async (data) => {
    const { client, provider } = setup()

    await expect(provider.initiatePayment(initiate(data))).rejects.toThrow()
    expect(client.createOrder).not.toHaveBeenCalled()
  })
})

describe("status", () => {
  it.each([
    [approved(), "authorized"],
    [order({ status: "action_required" }), "pending"],
    [order({ status: "expired" }), "canceled"],
    [order({ status: "refunded" }), "canceled"],
  ])("authorizePayment and getPaymentStatus", async (current, status) => {
    const { provider } = setup(current)

    expect(await provider.authorizePayment({ data: sessionData })).toEqual({
      status,
      data: sessionData,
    })
    expect(await provider.getPaymentStatus({ data: sessionData })).toEqual({
      status,
      data: sessionData,
    })
  })

  it("does not authorize the paid order of another cart", async () => {
    const { provider } = setup(approved({ external_reference: "cart_2" }))

    await expect(
      provider.authorizePayment({ data: sessionData })
    ).rejects.toThrow("outro carrinho")
    expect(await provider.getPaymentStatus({ data: sessionData })).toEqual({
      status: "error",
      data: sessionData,
    })
  })

  it("does not authorize an order when the session has no cart", async () => {
    const { provider } = setup(approved())
    const data = { ...sessionData, cart_id: undefined }

    await expect(provider.authorizePayment({ data })).rejects.toThrow()
  })

  it("keeps idempotency keys of different carts apart", async () => {
    const { client, provider } = setup()

    await provider.initiatePayment(initiate({ email: "a@b.com", cart_id: "cart_1" }))
    await provider.initiatePayment(initiate({ email: "a@b.com", cart_id: "cart_2" }))

    const [first, second] = client.createOrder.mock.calls.map((call) => call[1])
    expect(first).toBe("cart_1:123.40")
    expect(second).toBe("cart_2:123.40")
  })

  it("capturePayment does not call the client", async () => {
    const { client, provider } = setup()

    expect(await provider.capturePayment({ data: sessionData })).toEqual({
      data: sessionData,
    })
    for (const call of Object.values(client)) {
      expect(call).not.toHaveBeenCalled()
    }
  })
})

describe.each(["deletePayment", "cancelPayment"] as const)("%s", (method) => {
  it("cancels only unpaid orders", async () => {
    const open = setup(order())
    await open.provider[method]({ data: sessionData })
    expect(open.client.cancelOrder).toHaveBeenCalledWith("ORD1", "cancel-ORD1")
    expect(open.client.refundOrder).not.toHaveBeenCalled()

    const paid = setup(approved())
    expect(await paid.provider[method]({ data: sessionData })).toEqual({
      data: sessionData,
    })
    expect(paid.client.cancelOrder).not.toHaveBeenCalled()
    expect(paid.client.refundOrder).not.toHaveBeenCalled()
  })

  it("does nothing without an order", async () => {
    const { client, provider } = setup()

    await provider[method]({ data: { cart_id: "cart_1" } })

    expect(client.getOrder).not.toHaveBeenCalled()
  })
})

describe("deletePayment of an Order that is not open", () => {
  it.each([
    ["paid", approved(), true],
    ["processing", order({ status: "processing", status_detail: "in_process" }), true],
    ["open", order(), false],
    ["expired", order({ status: "expired", status_detail: "expired" }), false],
  ])("%s Order: logged with its cart only when kept", async (_label, current, logged) => {
    const logger = { error: jest.fn() }
    const { provider } = setup(current, { logger })

    await provider.deletePayment({ data: sessionData })

    expect(logger.error).toHaveBeenCalledTimes(logged ? 1 : 0)
    if (logged) {
      expect(logger.error.mock.calls[0][0]).toContain("ORD1")
      expect(logger.error.mock.calls[0][0]).toContain("cart_1")
    }
  })
})

describe("refundPayment", () => {
  const context = { idempotency_key: "ref_1" }

  it.each([
    ["number", 123.4],
    ["raw value", { value: "123.4", precision: 20 }],
    ["BigNumber", new BigNumber("123.4")],
  ])("refunds everything when the amount is the paid one (%s)", async (_, amount) => {
    const { client, provider } = setup(approved())

    await provider.refundPayment({ data: sessionData, amount, context })

    expect(client.refundOrder.mock.calls).toEqual([["ORD1", "ref_1"]])
  })

  it("refunds part of the first processed payment", async () => {
    const { client, provider } = setup(approved())

    const result = await provider.refundPayment({
      data: sessionData,
      amount: { value: "20.5", precision: 20 },
      context,
    })

    expect(client.refundOrder.mock.calls).toEqual([
      ["ORD1", "ref_1", { transactionId: "PAY1", amount: "20.50" }],
    ])
    expect(result).toEqual({ data: sessionData })
  })

  it("does not call MP again for an order already refunded there", async () => {
    const { client, provider } = setup(order({ status: "refunded" }))

    await provider.refundPayment({ data: sessionData, amount: 123.4, context })

    expect(client.refundOrder).not.toHaveBeenCalled()
  })

  it("fails when there is no approved payment", async () => {
    const { client, provider } = setup(order())

    await expect(
      provider.refundPayment({ data: sessionData, amount: 10, context })
    ).rejects.toThrow()
    expect(client.refundOrder).not.toHaveBeenCalled()
  })
})

describe("updatePayment", () => {
  const update = (amount: number) => ({
    amount,
    currency_code: "brl",
    data: sessionData,
    context: {},
  })

  it("does nothing with the same amount", async () => {
    const { client, provider } = setup()

    expect(await provider.updatePayment(update(123.4))).toEqual({
      data: sessionData,
    })
    for (const call of Object.values(client)) {
      expect(call).not.toHaveBeenCalled()
    }
  })

  it("cancels the open order and creates a new one", async () => {
    const { client, provider } = setup()

    const result = await provider.updatePayment(update(200))

    expect(client.cancelOrder).toHaveBeenCalledWith("ORD1", "cancel-ORD1")
    expect(client.createOrder).toHaveBeenCalledWith(
      expect.objectContaining({ total_amount: "200.00" }),
      "cart_1:ORD1-200.00"
    )
    expect(result.data).toMatchObject({
      mp_order_id: "ORD_NEW",
      amount: "200.00",
      email: "a@b.com",
    })
  })

  it("does not cancel an expired order before replacing it", async () => {
    const { client, provider } = setup(order({ status: "expired" }))

    await provider.updatePayment(update(200))

    expect(client.cancelOrder).not.toHaveBeenCalled()
    expect(client.createOrder).toHaveBeenCalled()
  })

  it("keeps a paid order", async () => {
    const { client, provider } = setup(approved())

    expect(await provider.updatePayment(update(200))).toEqual({
      data: sessionData,
    })
    expect(client.cancelOrder).not.toHaveBeenCalled()
    expect(client.createOrder).not.toHaveBeenCalled()
  })
})

it("getWebhookActionAndData is not supported and does not call the client", async () => {
  const { client, provider } = setup()

  expect(
    await provider.getWebhookActionAndData({
      data: { data: { id: "ORD1" } },
      rawData: "",
      headers: {},
    })
  ).toEqual({ action: "not_supported" })
  expect(client.getOrder).not.toHaveBeenCalled()
})

describe("idempotency keys", () => {
  // Ids do Medusa reais têm 26 caracteres depois do prefixo.
  const cartId = "cart_01JQZ8Y5V3K7N2M4P6R8T0W2X4"
  const sessionId = "payses_01JQZ8Y5V3K7N2M4P6R8T0W2X4"
  const mpOrderId = "ORD01JQZ8Y5V3K7N2M4P6R8T0W2X4ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
  const longData = { ...sessionData, mp_order_id: mpOrderId, cart_id: cartId }
  const longOrder = (extra: Partial<MpOrder> = {}) =>
    order({ id: mpOrderId, external_reference: cartId, ...extra })

  const keyOf = (call: unknown[] | undefined) => call?.[1] as string

  it("create keys fit in 64 characters, deterministic and per cart", async () => {
    const { client, provider } = setup()
    const create = (cart: string) =>
      provider.initiatePayment(
        initiate({ email: "a@b.com", cart_id: cart, session_id: sessionId })
      )

    await create(cartId)
    await create(cartId)
    await create(`${cartId}Z`)

    const keys = client.createOrder.mock.calls.map(keyOf)
    for (const key of keys) {
      expect(key.length).toBeLessThanOrEqual(64)
    }
    expect(keys[0]).toBe(keys[1])
    expect(keys[2]).not.toBe(keys[0])
  })

  it("update keys fit in 64 characters", async () => {
    const { client, provider } = setup(longOrder())

    await provider.updatePayment({
      amount: 200,
      currency_code: "brl",
      data: longData,
      context: {},
    })

    expect(keyOf(client.cancelOrder.mock.calls[0]).length).toBeLessThanOrEqual(64)
    expect(keyOf(client.createOrder.mock.calls[0]).length).toBeLessThanOrEqual(64)
  })

  it("cancel keys fit in 64 characters", async () => {
    const { client, provider } = setup(longOrder())

    await provider.cancelPayment({ data: longData })

    expect(keyOf(client.cancelOrder.mock.calls[0]).length).toBeLessThanOrEqual(64)
  })

  it.each([
    ["the Medusa key", { idempotency_key: `${"ref_".repeat(10)}${sessionId}` }],
    ["no Medusa key", {}],
  ])("refund keys fit in 64 characters (%s)", async (_, context) => {
    const { client, provider } = setup(
      approved({ id: mpOrderId, external_reference: cartId })
    )

    await provider.refundPayment({ data: longData, amount: 20.5, context })

    expect(keyOf(client.refundOrder.mock.calls[0]).length).toBeLessThanOrEqual(64)
  })
})
