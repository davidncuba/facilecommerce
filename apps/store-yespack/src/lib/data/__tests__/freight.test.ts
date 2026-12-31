import { beforeEach, describe, expect, it, vi } from "vitest"

const fetch = vi.fn()
const lookupCepAction = vi.fn()
const retrieveCart = vi.fn()
const updateCart = vi.fn()

vi.mock("server-only", () => ({}))
vi.mock("@lib/config", () => ({
  sdk: { client: { fetch: (...args: unknown[]) => fetch(...args) } },
}))
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "cf-connecting-ip": "203.0.113.7" }),
}))
vi.mock("../cookies", () => ({ getAuthHeaders: async () => ({}) }))
vi.mock("../cart", () => ({
  retrieveCart: (...args: unknown[]) => retrieveCart(...args),
  updateCart: (...args: unknown[]) => updateCart(...args),
}))
vi.mock("@modules/yespack/checkout/actions", () => ({
  lookupCepAction: (...args: unknown[]) => lookupCepAction(...args),
}))

const { retrieveFreight, setCartPostalCodeAction } = await import("../freight")

const raw = (overrides: Record<string, unknown> = {}) => ({
  shipping_option_id: "so_1",
  name: "Correios PAC",
  carrier: "Correios",
  amount: 25,
  real_amount: 25,
  free: false,
  carrier_days: 5,
  total_days: 12,
  ...overrides,
})

beforeEach(() => {
  for (const mock of [fetch, lookupCepAction, retrieveCart, updateCart]) {
    mock.mockReset()
  }
  vi.stubEnv("STORE_SERVER_SECRET", "segredo-da-loja")
})

describe("retrieveFreight", () => {
  it("lê a rota de frete sem cache, com o IP do comprador", async () => {
    fetch.mockResolvedValue({ status: "ok", options: [raw()] })

    await expect(retrieveFreight("cart_1")).resolves.toEqual({
      status: "ok",
      options: [
        {
          shippingOptionId: "so_1",
          name: "Correios PAC",
          carrier: "Correios",
          amount: 25,
          realAmount: 25,
          free: false,
          totalDays: 12,
        },
      ],
    })
    expect(fetch).toHaveBeenCalledWith("/store/carts/cart_1/freight", {
      method: "GET",
      headers: {
        "x-facile-client-ip": "203.0.113.7",
        "x-facile-store-secret": "segredo-da-loja",
      },
      cache: "no-store",
    })
  })

  it("ordena do mais barato para o mais caro; no empate, o mais rápido", async () => {
    fetch.mockResolvedValue({
      status: "ok",
      options: [
        raw({ shipping_option_id: "so_sedex", amount: 21.96, total_days: 5 }),
        raw({ shipping_option_id: "so_lento", amount: 15.23, total_days: 9 }),
        raw({ shipping_option_id: "so_gratis", amount: 0, free: true, total_days: 10 }),
        raw({ shipping_option_id: "so_rapido", amount: 15.23, total_days: 6 }),
      ],
    })

    const { options } = await retrieveFreight("cart_1")

    expect(options.map((o) => o.shippingOptionId)).toEqual([
      "so_gratis",
      "so_rapido",
      "so_lento",
      "so_sedex",
    ])
  })

  it("opção sem preço numérico nunca aparece", async () => {
    fetch.mockResolvedValue({
      status: "ok",
      options: [
        raw({ shipping_option_id: "so_a", amount: undefined, free: true }),
        raw({ shipping_option_id: "so_b", amount: null }),
        raw(),
      ],
    })

    const view = await retrieveFreight("cart_1")

    expect(view.options.map((o) => o.shippingOptionId)).toEqual(["so_1"])
  })

  it("só opções sem preço: fora do ar", async () => {
    fetch.mockResolvedValue({ status: "ok", options: [raw({ amount: null })] })

    await expect(retrieveFreight("cart_1")).resolves.toEqual({
      status: "unavailable",
      options: [],
    })
  })

  it("falha na leitura (500, rede): fora do ar", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    fetch.mockRejectedValue(new Error("HTTP 500"))

    await expect(retrieveFreight("cart_1")).resolves.toEqual({
      status: "unavailable",
      options: [],
    })
    expect(error).toHaveBeenCalled()
    error.mockRestore()
  })

  it("limite de consultas (429) não vira fora do ar", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    fetch.mockRejectedValue(
      Object.assign(new Error("Muitas consultas"), { status: 429 })
    )

    await expect(retrieveFreight("cart_1")).resolves.toEqual({
      status: "rate_limited",
      options: [],
    })
    error.mockRestore()
  })
})

describe("setCartPostalCodeAction", () => {
  const found = { status: "found", cep: { state: "sp" } }

  beforeEach(() => {
    lookupCepAction.mockResolvedValue(found)
    retrieveCart.mockResolvedValue({ id: "cart_1" })
    updateCart.mockResolvedValue({})
  })

  it("grava CEP, UF e país no endereço de entrega", async () => {
    await expect(setCartPostalCodeAction("01310-100")).resolves.toEqual({
      ok: true,
    })
    expect(lookupCepAction).toHaveBeenCalledWith("01310100")
    expect(updateCart).toHaveBeenCalledWith({
      shipping_address: {
        postal_code: "01310100",
        province: "SP",
        country_code: "br",
      },
    })
  })

  it.each(["", "123", "013101000"])("CEP %s inválido", async (cep) => {
    await expect(setCartPostalCodeAction(cep)).resolves.toEqual({
      ok: false,
      message: "Informe o CEP com 8 dígitos.",
    })
    expect(lookupCepAction).not.toHaveBeenCalled()
    expect(updateCart).not.toHaveBeenCalled()
  })

  it.each([
    [
      "not_found",
      "CEP não encontrado. Confira o número ou preencha o endereço.",
    ],
    ["unavailable", "Não foi possível consultar o CEP agora. Tente de novo."],
  ])("consulta %s: nada é gravado", async (status, message) => {
    lookupCepAction.mockResolvedValue({ status })

    await expect(setCartPostalCodeAction("01310100")).resolves.toEqual({
      ok: false,
      message,
    })
    expect(updateCart).not.toHaveBeenCalled()
  })

  const filled = {
    id: "caaddr_1",
    first_name: "Maria",
    last_name: "Souza",
    phone: "11987654321",
    address_1: "Avenida Paulista",
    city: "São Paulo",
    province: "sp",
    postal_code: "01310100",
    country_code: "br",
    metadata: { number: "1000", neighborhood: "Bela Vista" },
  }

  it("o mesmo CEP não apaga o endereço já preenchido", async () => {
    retrieveCart.mockResolvedValue({ id: "cart_1", shipping_address: filled })

    await expect(setCartPostalCodeAction("01310100")).resolves.toEqual({
      ok: true,
    })
    expect(updateCart).not.toHaveBeenCalled()
  })

  it("outro CEP limpa a rua antiga, guarda o contato e leva junto a nota igual", async () => {
    retrieveCart.mockResolvedValue({
      id: "cart_1",
      shipping_address: filled,
      billing_address: { ...filled, id: "caaddr_2" },
    })

    await setCartPostalCodeAction("20040002")

    const sent = updateCart.mock.calls[0][0]
    expect(sent.shipping_address).toMatchObject({
      postal_code: "20040002",
      province: "SP",
      country_code: "br",
      phone: "11987654321",
      first_name: "Maria",
      address_1: "",
      city: "",
      metadata: { number: "", neighborhood: "", ibge_code: "" },
    })
    expect(sent.billing_address).toEqual(sent.shipping_address)
  })

  it("nota diferente da entrega fica como está", async () => {
    retrieveCart.mockResolvedValue({
      id: "cart_1",
      shipping_address: filled,
      billing_address: { ...filled, address_1: "Outra rua" },
    })

    await setCartPostalCodeAction("20040002")

    expect(updateCart.mock.calls[0][0]).not.toHaveProperty("billing_address")
  })

  it("sem carrinho ou com recusa do servidor", async () => {
    retrieveCart.mockResolvedValueOnce(null)
    await expect(setCartPostalCodeAction("01310100")).resolves.toMatchObject({
      ok: false,
    })

    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    updateCart.mockRejectedValue(new Error("HTTP 500"))
    await expect(setCartPostalCodeAction("01310100")).resolves.toEqual({
      ok: false,
      message: "Não foi possível salvar agora. Tente de novo.",
    })
    error.mockRestore()
  })
})
