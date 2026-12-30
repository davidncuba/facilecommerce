import { redirect } from "next/navigation"
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const retrieveCart = vi.fn()
const updateCart = vi.fn()
const setShippingMethod = vi.fn()
const initiatePaymentSession = vi.fn()
const placeOrder = vi.fn()
const getCartId = vi.fn()
const getLastOrderId = vi.fn()
const requestHeaders = vi.fn()
const fetchMock = vi.fn()
const setLastOrderId = vi.fn()
const removeCartId = vi.fn()
const revalidateTag = vi.fn()

vi.mock("@lib/data/cart", () => ({
  retrieveCart: (...args: unknown[]) => retrieveCart(...args),
  updateCart: (...args: unknown[]) => updateCart(...args),
  setShippingMethod: (...args: unknown[]) => setShippingMethod(...args),
  initiatePaymentSession: (...args: unknown[]) =>
    initiatePaymentSession(...args),
  placeOrder: (...args: unknown[]) => placeOrder(...args),
}))

vi.mock("@lib/data/cookies", () => ({
  getCartId: () => getCartId(),
  getLastOrderId: () => getLastOrderId(),
  setLastOrderId: (...args: unknown[]) => setLastOrderId(...args),
  removeCartId: () => removeCartId(),
  getCacheTag: async (tag: string) => `${tag}-1`,
}))

vi.mock("server-only", () => ({}))
vi.mock("next/cache", () => ({
  revalidateTag: (...args: unknown[]) => revalidateTag(...args),
}))

vi.mock("next/headers", () => ({
  headers: () => requestHeaders(),
}))

vi.stubEnv("NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY", "pk_teste")
vi.stubEnv("STORE_SERVER_SECRET", "segredo-da-loja")
vi.stubGlobal("fetch", fetchMock)

const {
  lookupCepAction,
  payWithMercadoPagoAction,
  saveAddressAction,
  saveBuyerAction,
  saveContactAction,
  saveShippingAction,
  syncPaymentAction,
} = await import("../actions")

const CHECK_FIELDS = "Confira os campos destacados."

// Como o `medusaError` do starter embrulha a recusa do servidor.
const starterError = (message: string) =>
  new Error(`Error setting up the request: ${message}.`)

const pfBuyer = {
  type: "pf",
  document: "52998224725",
  name: "[FICTÍCIO] Maria Souza",
}

const address = {
  postal_code: "01310100",
  street: "Avenida Paulista",
  number: "1000",
  complement: "",
  neighborhood: "Bela Vista",
  city: "São Paulo",
  province: "SP",
  ibge_code: "3550308",
}

const savedAddress = {
  id: "caaddr_1",
  first_name: "[FICTÍCIO]",
  last_name: "João",
  company: "[FICTÍCIO] Empresa Ltda",
  phone: "11987654321",
  address_1: "Avenida Paulista",
  address_2: "",
  city: "São Paulo",
  province: "SP",
  postal_code: "01310100",
  country_code: "br",
  metadata: { number: "1000", neighborhood: "Bela Vista" },
}

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  })

let warn: ReturnType<typeof vi.spyOn>
let error: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  for (const mock of [
    retrieveCart,
    updateCart,
    setShippingMethod,
    initiatePaymentSession,
    placeOrder,
    getCartId,
    getLastOrderId,
    requestHeaders,
    fetchMock,
    setLastOrderId,
    removeCartId,
    revalidateTag,
  ]) {
    mock.mockReset()
  }
  updateCart.mockResolvedValue({})
  getCartId.mockResolvedValue("cart_1")
  requestHeaders.mockResolvedValue(
    new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" })
  )
  warn = vi.spyOn(console, "warn").mockImplementation(() => {})
  error = vi.spyOn(console, "error").mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

afterAll(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe("saveContactAction", () => {
  it("campos inválidos não chegam ao carrinho", async () => {
    await expect(
      saveContactAction({ email: "maria", phone: "987654321" })
    ).resolves.toEqual({
      ok: false,
      message: CHECK_FIELDS,
      fields: {
        email: "Informe um e-mail válido.",
        phone: "Informe um telefone com DDD.",
      },
    })
    expect(updateCart).not.toHaveBeenCalled()
  })

  it("sem endereço ainda, o telefone abre o endereço de entrega", async () => {
    retrieveCart.mockResolvedValue({ id: "cart_1" })

    await expect(
      saveContactAction({
        email: " maria@example.com ",
        phone: "(11) 98765-4321",
      })
    ).resolves.toEqual({ ok: true })
    expect(updateCart).toHaveBeenCalledWith({
      email: "maria@example.com",
      shipping_address: { phone: "11987654321", country_code: "br" },
    })
  })

  it("com endereços salvos, troca só o telefone deles", async () => {
    retrieveCart.mockResolvedValue({
      id: "cart_1",
      shipping_address: savedAddress,
      billing_address: { ...savedAddress, id: "caaddr_2" },
    })

    await saveContactAction({ email: "maria@example.com", phone: "1132654321" })

    expect(updateCart).toHaveBeenCalledWith({
      email: "maria@example.com",
      shipping_address: { id: "caaddr_1", phone: "1132654321" },
      billing_address: { id: "caaddr_2", phone: "1132654321" },
    })
  })

  it("sem carrinho, avisa", async () => {
    retrieveCart.mockResolvedValue(null)

    const result = await saveContactAction({
      email: "maria@example.com",
      phone: "1132654321",
    })

    expect(result).toEqual({ ok: false, message: expect.any(String) })
    expect(updateCart).not.toHaveBeenCalled()
  })
})

describe("saveBuyerAction", () => {
  const form = {
    type: "pf" as const,
    name: "[FICTÍCIO] Maria Souza",
    document: "529.982.247-25",
    company_name: "",
    icms: "" as const,
    state_registration: "",
  }

  it("grava o buyer e mantém as outras chaves do metadata", async () => {
    retrieveCart.mockResolvedValue({
      id: "cart_1",
      metadata: { origem: "campanha", buyer: { type: "pj" } },
    })

    await expect(saveBuyerAction(form)).resolves.toEqual({ ok: true })
    expect(updateCart).toHaveBeenCalledWith({
      metadata: { origem: "campanha", buyer: pfBuyer },
    })
  })

  it("devolve os erros por campo", async () => {
    await expect(
      saveBuyerAction({ ...form, document: "52998224724" })
    ).resolves.toEqual({
      ok: false,
      message: CHECK_FIELDS,
      fields: { document: "CPF inválido. Confira o número." },
    })
    expect(updateCart).not.toHaveBeenCalled()
  })

  it("PJ → PF: o endereço salvo perde a empresa e leva o novo nome", async () => {
    retrieveCart.mockResolvedValue({
      id: "cart_1",
      metadata: {},
      shipping_address: savedAddress,
      billing_address: savedAddress,
    })

    await saveBuyerAction(form)

    const sent = updateCart.mock.calls[0][0]
    expect(sent.shipping_address).not.toHaveProperty("company")
    expect(sent.shipping_address).toMatchObject({
      first_name: "[FICTÍCIO]",
      last_name: "Maria Souza",
      phone: "11987654321",
      address_1: "Avenida Paulista",
      metadata: { number: "1000", neighborhood: "Bela Vista" },
    })
    expect(sent.billing_address).toEqual(sent.shipping_address)
  })

  it("só com o telefone salvo, não mexe no endereço", async () => {
    retrieveCart.mockResolvedValue({
      id: "cart_1",
      shipping_address: { id: "caaddr_1", phone: "11987654321" },
    })

    await saveBuyerAction(form)

    expect(updateCart).toHaveBeenCalledWith({ metadata: { buyer: pfBuyer } })
  })
})

describe("saveAddressAction", () => {
  it("mesmo endereço na nota, com o telefone e o comprador do carrinho", async () => {
    retrieveCart.mockResolvedValue({
      id: "cart_1",
      metadata: { buyer: pfBuyer },
      shipping_address: { id: "caaddr_1", phone: "11987654321" },
    })

    await expect(
      saveAddressAction({ shipping: address, sameForBilling: true })
    ).resolves.toEqual({ ok: true })

    const sent = updateCart.mock.calls[0][0]
    expect(sent.shipping_address).toMatchObject({
      first_name: "[FICTÍCIO]",
      last_name: "Maria Souza",
      phone: "11987654321",
      postal_code: "01310100",
      metadata: { number: "1000", neighborhood: "Bela Vista", ibge_code: "3550308" },
    })
    expect(sent.billing_address).toEqual(sent.shipping_address)
  })

  it("outro endereço na nota", async () => {
    retrieveCart.mockResolvedValue({
      id: "cart_1",
      metadata: { buyer: pfBuyer },
      shipping_address: { id: "caaddr_1", phone: "11987654321" },
    })
    const billing = { ...address, number: "20", ibge_code: "" }

    await saveAddressAction({ shipping: address, sameForBilling: false, billing })

    const sent = updateCart.mock.calls[0][0]
    expect(sent.billing_address.metadata).toEqual({
      number: "20",
      neighborhood: "Bela Vista",
    })
  })

  it("erros com o prefixo de cada endereço", async () => {
    const result = await saveAddressAction({
      shipping: { ...address, number: "" },
      sameForBilling: false,
      billing: { ...address, city: "" },
    })

    expect(result).toEqual({
      ok: false,
      message: CHECK_FIELDS,
      fields: {
        "shipping.number": "Informe o número.",
        "billing.city": "Informe a cidade.",
      },
    })
    expect(updateCart).not.toHaveBeenCalled()
  })

  it("sem comprador salvo, pede os dados do comprador", async () => {
    retrieveCart.mockResolvedValue({
      id: "cart_1",
      shipping_address: { id: "caaddr_1", phone: "11987654321" },
    })

    await expect(
      saveAddressAction({ shipping: address, sameForBilling: true })
    ).resolves.toEqual({ ok: false, message: "Informe os dados do comprador." })
  })

  it("sem telefone salvo, pede o telefone", async () => {
    retrieveCart.mockResolvedValue({ id: "cart_1", metadata: { buyer: pfBuyer } })

    await expect(
      saveAddressAction({ shipping: address, sameForBilling: true })
    ).resolves.toEqual({ ok: false, message: "Informe um telefone com DDD." })
  })

  it("recusa do servidor volta com o texto dele", async () => {
    retrieveCart.mockResolvedValue({
      id: "cart_1",
      metadata: { buyer: pfBuyer },
      shipping_address: { id: "caaddr_1", phone: "11987654321" },
    })
    updateCart.mockRejectedValue(
      starterError("Country with code xx is not within region Brasil")
    )

    await expect(
      saveAddressAction({ shipping: address, sameForBilling: true })
    ).resolves.toEqual({
      ok: false,
      message: "Não foi possível salvar agora. Tente de novo.",
    })
    expect(error).toHaveBeenCalled()
  })
})

describe("lookupCepAction", () => {
  const cep = {
    postal_code: "01310100",
    street: "Avenida Paulista",
    neighborhood: "Bela Vista",
    city: "São Paulo",
    state: "SP",
    ibge_code: "3550308",
  }

  it("200: devolve o endereço e repassa a chave e o IP do cliente", async () => {
    fetchMock.mockResolvedValue(reply(200, { cep }))

    await expect(lookupCepAction("01310-100")).resolves.toEqual({
      status: "found",
      cep,
    })

    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit]
    const headers = new Headers(init.headers)
    expect(url.toString()).toMatch(/\/store\/cep\/01310100$/)
    expect(headers.get("x-publishable-api-key")).toBe("pk_teste")
    expect(headers.get("x-facile-client-ip")).toBe("203.0.113.7")
    expect(headers.get("x-facile-store-secret")).toBe("segredo-da-loja")
  })

  it("404: not_found", async () => {
    fetchMock.mockResolvedValue(reply(404, { message: "CEP não encontrado." }))

    await expect(lookupCepAction("01310100")).resolves.toEqual({
      status: "not_found",
    })
  })

  it.each([400, 429, 503])("%i: unavailable", async (status) => {
    fetchMock.mockResolvedValue(reply(status, { message: "x" }))

    await expect(lookupCepAction("01310100")).resolves.toEqual({
      status: "unavailable",
    })
    expect(warn).toHaveBeenCalled()
  })

  it("erro de rede: unavailable", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"))

    await expect(lookupCepAction("01310100")).resolves.toEqual({
      status: "unavailable",
    })
    expect(error).toHaveBeenCalled()
  })

  it("CEP sem 8 dígitos nem chega ao backend", async () => {
    await expect(lookupCepAction("0131")).resolves.toEqual({
      status: "unavailable",
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe("saveShippingAction", () => {
  it("adiciona o método de entrega ao carrinho do cookie", async () => {
    setShippingMethod.mockResolvedValue(undefined)

    await expect(saveShippingAction("so_1")).resolves.toEqual({ ok: true })
    expect(setShippingMethod).toHaveBeenCalledWith({
      cartId: "cart_1",
      shippingMethodId: "so_1",
    })
  })

  it("sem carrinho, avisa", async () => {
    getCartId.mockResolvedValue(undefined)

    await expect(saveShippingAction("so_1")).resolves.toEqual({
      ok: false,
      message: expect.any(String),
    })
    expect(setShippingMethod).not.toHaveBeenCalled()
  })
})

const PROVIDER = "pp_mercadopago_mercadopago"
const CHECKOUT_URL = "https://mp.example/checkout/1"
const NEW_URL = "https://mp.example/checkout/2"
const RECEBIDO =
  "Recebemos seu pagamento, vamos entrar em contato para confirmar o pedido."
const PAYMENT_FAILED = "Não foi possível concluir o pagamento. Tente de novo."

const mpSession = (
  data: Record<string, unknown> = {},
  status = "pending"
) => ({
  provider_id: PROVIDER,
  status,
  data: { checkout_url: CHECKOUT_URL, amount: "125.30", ...data },
})

const payCart = (
  sessions: ReturnType<typeof mpSession>[] = [],
  extra: Record<string, unknown> = {}
) => ({
  id: "cart_1",
  email: "maria@example.com",
  total: 125.3,
  metadata: {},
  payment_collection: sessions.length
    ? { id: "paycol_1", payment_sessions: sessions }
    : undefined,
  ...extra,
})

const redirectsTo = (url: string) => ({
  digest: expect.stringContaining(`;${url};`),
})

describe("payWithMercadoPagoAction", () => {
  beforeEach(() => {
    initiatePaymentSession.mockResolvedValue({
      payment_collection: {
        payment_sessions: [mpSession({ checkout_url: NEW_URL })],
      },
    })
  })

  it.each(["pending", "requires_more", "authorized", "captured"])(
    "reuses live session with same amount (%s)",
    async (status) => {
      retrieveCart.mockResolvedValue(payCart([mpSession({}, status)]))
      fetchMock.mockResolvedValue(
        reply(200, { state: "waiting", checkout_url: CHECKOUT_URL })
      )

      await expect(payWithMercadoPagoAction()).rejects.toMatchObject(
        redirectsTo(CHECKOUT_URL)
      )
      expect(String(fetchMock.mock.calls[0][0])).toMatch(
        /\/store\/mercadopago\/carts\/cart_1\/sync$/
      )
      expect(initiatePaymentSession).not.toHaveBeenCalled()
      expect(placeOrder).not.toHaveBeenCalled()
    }
  )

  it.each([
    ["none", { state: "none" }],
    ["waiting sem url", { state: "waiting" }],
  ])("sessão viva com Order morta (%s): inicia outra", async (_case, sync) => {
    const cart = payCart([mpSession()])
    retrieveCart.mockResolvedValue(cart)
    fetchMock.mockResolvedValue(reply(200, sync))

    await expect(payWithMercadoPagoAction()).rejects.toMatchObject(
      redirectsTo(NEW_URL)
    )
    expect(initiatePaymentSession).toHaveBeenCalledWith(cart, {
      provider_id: PROVIDER,
      data: { email: "maria@example.com", cart_id: "cart_1" },
    })
  })

  it("sync diz placed: vai para o pedido", async () => {
    retrieveCart.mockResolvedValue(payCart([mpSession()]))
    fetchMock.mockResolvedValue(
      reply(200, { state: "placed", order_id: "order_1" })
    )

    await expect(payWithMercadoPagoAction()).rejects.toMatchObject(
      redirectsTo("/pedido/order_1/confirmado")
    )
    expect(setLastOrderId).toHaveBeenCalledWith("order_1")
    expect(removeCartId).toHaveBeenCalled()
    expect(initiatePaymentSession).not.toHaveBeenCalled()
  })

  it("sync diz received: texto de recebido", async () => {
    retrieveCart.mockResolvedValue(payCart([mpSession()]))
    fetchMock.mockResolvedValue(reply(200, { state: "received" }))

    await expect(payWithMercadoPagoAction()).resolves.toEqual({
      ok: false,
      message: RECEBIDO,
    })
    expect(initiatePaymentSession).not.toHaveBeenCalled()
  })

  it("sync sem resposta: não reusa nem abre outra cobrança", async () => {
    retrieveCart.mockResolvedValue(payCart([mpSession()]))
    fetchMock.mockResolvedValue(reply(429, { message: "Muitas consultas." }))

    await expect(payWithMercadoPagoAction()).resolves.toEqual({
      ok: false,
      message: PAYMENT_FAILED,
    })
    expect(initiatePaymentSession).not.toHaveBeenCalled()
  })

  it("lê o carrinho sem cache, com total, e-mail e metadata", async () => {
    retrieveCart.mockResolvedValue(payCart())

    await expect(payWithMercadoPagoAction()).rejects.toBeDefined()
    const [, fields, cache] = retrieveCart.mock.calls[0]
    for (const field of ["completed_at", "total", "email", "metadata"]) {
      expect(fields).toContain(field)
    }
    expect(cache).toBe("no-store")
  })

  it.each([
    ["total changed", mpSession({ amount: "100.00" })],
    ["session canceled", mpSession({}, "canceled")],
    ["session without url", mpSession({ checkout_url: "" })],
    ["other provider", { ...mpSession(), provider_id: "pp_other" }],
  ])("new session when %s", async (_case, session) => {
    const cart = payCart([session])
    retrieveCart.mockResolvedValue(cart)

    await expect(payWithMercadoPagoAction()).rejects.toMatchObject(
      redirectsTo(NEW_URL)
    )
    expect(initiatePaymentSession).toHaveBeenCalledWith(cart, {
      provider_id: PROVIDER,
      data: { email: "maria@example.com", cart_id: "cart_1" },
    })
  })

  it("sessão nova sem checkout_url: avisa", async () => {
    retrieveCart.mockResolvedValue(payCart())
    initiatePaymentSession.mockResolvedValue({ payment_collection: {} })

    await expect(payWithMercadoPagoAction()).resolves.toEqual({
      ok: false,
      message: PAYMENT_FAILED,
    })
  })

  it("completed cart goes to order", async () => {
    retrieveCart.mockResolvedValue(
      payCart([mpSession({}, "authorized")], {
        completed_at: "2026-12-29T10:00:00Z",
        metadata: { payment_received: {} },
      })
    )
    placeOrder.mockImplementation(() => redirect("/pedido/order_1/confirmado"))

    await expect(payWithMercadoPagoAction()).rejects.toMatchObject(
      redirectsTo("/pedido/order_1/confirmado")
    )
    expect(initiatePaymentSession).not.toHaveBeenCalled()
    expect(placeOrder).toHaveBeenCalledWith("cart_1")
  })

  it("falhou porque o pedido saiu no meio do caminho: vai para o pedido", async () => {
    retrieveCart
      .mockResolvedValueOnce(payCart())
      .mockResolvedValueOnce({
        id: "cart_1",
        completed_at: "2026-12-29T10:00:00Z",
      })
    initiatePaymentSession.mockRejectedValue(starterError("Cart is completed"))
    placeOrder.mockImplementation(() => redirect("/pedido/order_1/confirmado"))

    await expect(payWithMercadoPagoAction()).rejects.toMatchObject(
      redirectsTo("/pedido/order_1/confirmado")
    )
    expect(retrieveCart).toHaveBeenLastCalledWith(
      "cart_1",
      expect.stringContaining("completed_at"),
      "no-store"
    )
  })

  it("received cart shows received copy (409 da sessão)", async () => {
    retrieveCart.mockResolvedValue(payCart())
    initiatePaymentSession.mockRejectedValue(starterError(RECEBIDO))

    await expect(payWithMercadoPagoAction()).resolves.toEqual({
      ok: false,
      message: RECEBIDO,
    })
  })

  it("carrinho com pagamento recebido não volta ao Mercado Pago", async () => {
    retrieveCart.mockResolvedValue(
      payCart([mpSession()], { metadata: { payment_received: {} } })
    )

    await expect(payWithMercadoPagoAction()).resolves.toEqual({
      ok: false,
      message: RECEBIDO,
    })
    expect(initiatePaymentSession).not.toHaveBeenCalled()
  })

  it.each([
    "CPF inválido. Confira o número.",
    "A quantidade mínima deste produto é 10 caixas.",
  ])("recusa devolve o texto do servidor: %s", async (message) => {
    retrieveCart.mockResolvedValue(payCart())
    initiatePaymentSession.mockRejectedValue(starterError(message))

    await expect(payWithMercadoPagoAction()).resolves.toEqual({
      ok: false,
      message,
    })
    expect(placeOrder).not.toHaveBeenCalled()
  })

  it("sem carrinho, avisa", async () => {
    retrieveCart.mockResolvedValue(null)
    getCartId.mockResolvedValue(undefined)

    await expect(payWithMercadoPagoAction()).resolves.toEqual({
      ok: false,
      message: "Não encontramos o seu carrinho. Volte ao carrinho e tente de novo.",
    })
  })

  it("carrinho novo que não carregou não leva ao pedido anterior", async () => {
    retrieveCart.mockResolvedValue(null)
    getCartId.mockResolvedValue("cart_2")
    getLastOrderId.mockResolvedValue("order_1")

    await expect(payWithMercadoPagoAction()).resolves.toMatchObject({
      ok: false,
    })
  })

  it("segundo envio, com o carrinho já virado pedido: vai para o pedido", async () => {
    retrieveCart.mockResolvedValue(null)
    getCartId.mockResolvedValue(undefined)
    getLastOrderId.mockResolvedValue("order_1")

    await expect(payWithMercadoPagoAction()).rejects.toMatchObject(
      redirectsTo("/pedido/order_1/confirmado")
    )
  })
})

describe("syncPaymentAction", () => {
  it("consulta o backend com o IP do cliente", async () => {
    fetchMock.mockResolvedValue(
      reply(200, { state: "waiting", checkout_url: CHECKOUT_URL })
    )

    await expect(syncPaymentAction()).resolves.toEqual({ state: "waiting" })

    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit]
    const headers = new Headers(init.headers)
    expect(url.toString()).toMatch(/\/store\/mercadopago\/carts\/cart_1\/sync$/)
    expect(init.method).toBe("POST")
    expect(headers.get("x-publishable-api-key")).toBe("pk_teste")
    expect(headers.get("x-facile-client-ip")).toBe("203.0.113.7")
    expect(headers.get("x-facile-store-secret")).toBe("segredo-da-loja")
    expect(removeCartId).not.toHaveBeenCalled()
  })

  it("placed: grava o último pedido e apaga o cookie do carrinho", async () => {
    fetchMock.mockResolvedValue(
      reply(200, { state: "placed", order_id: "order_1" })
    )

    await expect(syncPaymentAction()).resolves.toEqual({
      state: "placed",
      order_id: "order_1",
    })
    expect(setLastOrderId).toHaveBeenCalledWith("order_1")
    expect(removeCartId).toHaveBeenCalled()
    expect(revalidateTag).toHaveBeenCalledWith("carts-1", { expire: 0 })
    expect(revalidateTag).toHaveBeenCalledWith("orders-1", { expire: 0 })
  })

  it.each(["received", "none"])("%s passa adiante", async (state) => {
    fetchMock.mockResolvedValue(reply(200, { state }))

    await expect(syncPaymentAction()).resolves.toEqual({ state })
  })

  it("sem cookie de carrinho nem de pedido: no_cart, sem chamar o backend", async () => {
    getCartId.mockResolvedValue(undefined)
    getLastOrderId.mockResolvedValue(undefined)

    await expect(syncPaymentAction()).resolves.toEqual({ state: "no_cart" })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("sem cookie de carrinho, mas com pedido recém-criado: placed", async () => {
    getCartId.mockResolvedValue(undefined)
    getLastOrderId.mockResolvedValue("order_1")

    await expect(syncPaymentAction()).resolves.toEqual({
      state: "placed",
      order_id: "order_1",
    })
  })

  it.each([429, 500])("%i do backend: continua esperando", async (status) => {
    fetchMock.mockResolvedValue(reply(status, { message: "x" }))

    await expect(syncPaymentAction()).resolves.toEqual({ state: "waiting" })
  })
})
