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
}))

vi.mock("next/headers", () => ({
  headers: () => requestHeaders(),
}))

vi.stubEnv("NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY", "pk_teste")
vi.stubGlobal("fetch", fetchMock)

const {
  lookupCepAction,
  placeOrderAction,
  saveAddressAction,
  saveBuyerAction,
  saveContactAction,
  saveShippingAction,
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
    expect(headers.get("x-forwarded-for")).toBe("203.0.113.7")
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

describe("placeOrderAction", () => {
  const cart = (sessions: { provider_id: string; status: string }[] = []) => ({
    id: "cart_1",
    payment_collection: sessions.length
      ? { id: "paycol_1", payment_sessions: sessions }
      : undefined,
  })

  it("inicia o pagamento de teste que falta e conclui", async () => {
    retrieveCart.mockResolvedValue(cart())
    placeOrder.mockImplementation(() => redirect("/pedido/order_1/confirmado"))

    await expect(placeOrderAction()).rejects.toMatchObject({
      digest: expect.stringContaining("/pedido/order_1/confirmado"),
    })
    expect(initiatePaymentSession).toHaveBeenCalledWith(cart(), {
      provider_id: "pp_system_default",
    })
    expect(placeOrder).toHaveBeenCalled()
  })

  it("com a sessão já iniciada, só conclui", async () => {
    retrieveCart.mockResolvedValue(
      cart([{ provider_id: "pp_system_default", status: "pending" }])
    )
    placeOrder.mockImplementation(() => redirect("/pedido/order_1/confirmado"))

    await expect(placeOrderAction()).rejects.toBeDefined()
    expect(initiatePaymentSession).not.toHaveBeenCalled()
  })

  it("lê se o carrinho já foi concluído", async () => {
    retrieveCart.mockResolvedValue(cart())
    placeOrder.mockImplementation(() => redirect("/pedido/order_1/confirmado"))

    await expect(placeOrderAction()).rejects.toBeDefined()
    expect(retrieveCart.mock.calls[0][1]).toEqual(
      expect.stringContaining("completed_at")
    )
  })

  it.each(["requires_more", "authorized", "captured"])(
    "sessão %s já existe: não inicia outra",
    async (status) => {
      retrieveCart.mockResolvedValue(
        cart([{ provider_id: "pp_system_default", status }])
      )
      placeOrder.mockImplementation(() =>
        redirect("/pedido/order_1/confirmado")
      )

      await expect(placeOrderAction()).rejects.toBeDefined()
      expect(initiatePaymentSession).not.toHaveBeenCalled()
    }
  )

  it("carrinho concluído em outra aba: vai para o pedido sem reabrir o pagamento", async () => {
    retrieveCart.mockResolvedValue({
      ...cart([{ provider_id: "pp_system_default", status: "authorized" }]),
      completed_at: "2026-12-29T10:00:00Z",
    })
    placeOrder.mockImplementation(() => redirect("/pedido/order_1/confirmado"))

    await expect(placeOrderAction()).rejects.toMatchObject({
      digest: expect.stringContaining(";/pedido/order_1/confirmado;"),
    })
    expect(initiatePaymentSession).not.toHaveBeenCalled()
    expect(placeOrder).toHaveBeenCalledWith("cart_1")
  })

  it("falhou porque a outra aba concluiu antes: relê sem cache e vai para o pedido", async () => {
    retrieveCart
      .mockResolvedValueOnce(cart())
      .mockResolvedValueOnce({
        ...cart(),
        completed_at: "2026-12-29T10:00:00Z",
      })
    initiatePaymentSession.mockRejectedValue(starterError("Cart is completed"))
    placeOrder.mockImplementation(() => redirect("/pedido/order_1/confirmado"))

    await expect(placeOrderAction()).rejects.toMatchObject({
      digest: expect.stringContaining(";/pedido/order_1/confirmado;"),
    })
    expect(retrieveCart).toHaveBeenLastCalledWith(
      "cart_1",
      expect.stringContaining("completed_at"),
      "no-store"
    )
    expect(placeOrder).toHaveBeenCalledTimes(1)
  })

  it("falha com o carrinho ainda aberto não tenta concluir de novo", async () => {
    retrieveCart.mockResolvedValue(
      cart([{ provider_id: "pp_system_default", status: "pending" }])
    )
    placeOrder.mockRejectedValue(starterError("Payment sessions are required"))

    await expect(placeOrderAction()).resolves.toEqual({
      ok: false,
      message: "Não foi possível criar o pedido. Tente de novo.",
    })
    expect(placeOrder).toHaveBeenCalledTimes(1)
  })

  it.each([
    "CPF inválido. Confira o número.",
    "Informe um telefone com DDD.",
    "A quantidade mínima deste produto é 10 caixas.",
  ])("conclusão recusada devolve o texto do servidor: %s", async (message) => {
    retrieveCart.mockResolvedValue(
      cart([{ provider_id: "pp_system_default", status: "pending" }])
    )
    placeOrder.mockRejectedValue(starterError(message))

    await expect(placeOrderAction()).resolves.toEqual({ ok: false, message })
    expect(warn).toHaveBeenCalled()
  })

  it("recusa em inglês vira a mensagem fixa de pedido", async () => {
    retrieveCart.mockResolvedValue(
      cart([{ provider_id: "pp_system_default", status: "pending" }])
    )
    placeOrder.mockRejectedValue(
      starterError("Shipping methods are required to complete the cart")
    )

    await expect(placeOrderAction()).resolves.toEqual({
      ok: false,
      message: "Não foi possível criar o pedido. Tente de novo.",
    })
    expect(error).toHaveBeenCalled()
  })

  it("pagamento recusado (o carrinho volta sem pedido)", async () => {
    retrieveCart.mockResolvedValue(
      cart([{ provider_id: "pp_system_default", status: "pending" }])
    )
    placeOrder.mockResolvedValue({
      ...cart([{ provider_id: "pp_system_default", status: "error" }]),
      email: "maria@example.com",
      metadata: { buyer: pfBuyer },
    })

    await expect(placeOrderAction()).resolves.toEqual({
      ok: false,
      message: "Não foi possível concluir o pagamento. Tente de novo.",
    })
    // O carrinho devolvido vai para o log, sem os dados do comprador.
    expect(warn).toHaveBeenCalledWith(
      "[checkout] pagamento não autorizado na conclusão",
      {
        cart_id: "cart_1",
        payment_sessions: [{ provider_id: "pp_system_default", status: "error" }],
      }
    )
  })

  it("sem carrinho, avisa", async () => {
    retrieveCart.mockResolvedValue(null)
    getLastOrderId.mockResolvedValue(undefined)

    await expect(placeOrderAction()).resolves.toEqual({
      ok: false,
      message: "Não encontramos o seu carrinho. Volte ao carrinho e tente de novo.",
    })
    expect(placeOrder).not.toHaveBeenCalled()
  })

  it("carrinho novo que não carregou não leva ao pedido anterior", async () => {
    retrieveCart.mockResolvedValue(null)
    getCartId.mockResolvedValue("cart_2")
    getLastOrderId.mockResolvedValue("order_1")

    await expect(placeOrderAction()).resolves.toMatchObject({ ok: false })
  })

  it("segundo envio, com o carrinho já virado pedido: vai para o pedido", async () => {
    retrieveCart.mockResolvedValue(null)
    getCartId.mockResolvedValue(undefined)
    getLastOrderId.mockResolvedValue("order_1")

    await expect(placeOrderAction()).rejects.toMatchObject({
      digest: expect.stringContaining(";/pedido/order_1/confirmado;"),
    })
    expect(placeOrder).not.toHaveBeenCalled()
  })
})
