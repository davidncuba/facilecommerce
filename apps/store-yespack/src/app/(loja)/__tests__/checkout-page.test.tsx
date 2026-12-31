import { render, screen, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const retrieveCart = vi.fn()
const retrieveFreight = vi.fn()
const getVariantStock = vi.fn()
const getProductSpecs = vi.fn()
const redirect = vi.fn((to: string) => {
  throw new Error(`NEXT_REDIRECT:${to}`)
})

vi.mock("server-only", () => ({}))
vi.mock("@lib/data/cart", () => ({
  retrieveCart: (...args: unknown[]) => retrieveCart(...args),
}))
vi.mock("@lib/data/freight", () => ({
  retrieveFreight: (...args: unknown[]) => retrieveFreight(...args),
}))
vi.mock("@lib/yespack/variant-stock", () => ({
  getVariantStock: (id: string) => getVariantStock(id),
}))
vi.mock("@lib/yespack/specs", () => ({
  getProductSpecs: (id: string) => getProductSpecs(id),
}))
vi.mock("@modules/yespack/checkout/actions", () => ({
  // A seção de entrega consulta o CEP ao abrir, se ainda não há rua.
  lookupCepAction: async () => ({ status: "unavailable" }),
}))
vi.mock("next/navigation", () => ({
  redirect: (to: string) => redirect(to),
  useRouter: () => ({ refresh: () => {} }),
}))

const { default: Checkout, metadata } = await import("../checkout/page")

const line = (overrides: Record<string, unknown> = {}) => ({
  id: "item_1",
  product_id: "prod_1",
  variant_id: "v1",
  product_title: "Caixa kraft",
  variant_title: "15×15×5",
  quantity: 100,
  unit_price: 2,
  total: 200,
  created_at: "2026-12-29T10:00:00Z",
  metadata: { wholesale_tier_min_quantity: 100 },
  variant: { inventory_quantity: 500, manage_inventory: true },
  ...overrides,
})

const address = {
  id: "caaddr_1",
  first_name: "[FICTÍCIO]",
  last_name: "Maria Souza",
  phone: "11987654321",
  address_1: "Avenida Paulista",
  address_2: "Sala 2",
  city: "São Paulo",
  province: "sp",
  postal_code: "01310100",
  country_code: "br",
  metadata: { number: "1000", neighborhood: "Bela Vista", ibge_code: "3550308" },
}

const savedCart = {
  id: "cart_1",
  email: "maria@example.com",
  metadata: {
    buyer: {
      type: "pj",
      document: "11222333000181",
      name: "[FICTÍCIO] Maria Souza",
      company_name: "[FICTÍCIO] Doces Ltda",
      icms: "contribuinte",
      state_registration: "123.456.789",
    },
  },
  items: [line()],
  promotions: [{ id: "promo_1", code: "BEMVINDO", is_automatic: false }],
  item_subtotal: 200,
  discount_total: 10,
  shipping_total: 25,
  total: 215,
  shipping_address: address,
  billing_address: address,
  shipping_methods: [{ id: "sm_1", shipping_option_id: "so_test", amount: 25 }],
}

const OPTION = {
  shippingOptionId: "so_test",
  name: "Correios PAC",
  carrier: "Correios",
  amount: 25,
  realAmount: 25,
  free: false,
  totalDays: 12,
}

const spec = (overrides: Record<string, unknown> = {}) => ({
  minQuantity: 50,
  stepQuantity: 50,
  productionDays: 7,
  ...overrides,
})

const text = (element: Element) => element.textContent?.replace(/\s/g, " ") ?? ""

describe("página /checkout", () => {
  beforeEach(() => {
    retrieveCart.mockReset()
    retrieveFreight
      .mockReset()
      .mockResolvedValue({ status: "ok", options: [OPTION] })
    getVariantStock.mockReset().mockResolvedValue(new Map([["v1", 500]]))
    getProductSpecs.mockReset().mockResolvedValue(new Map([["v1", spec()]]))
    redirect.mockClear()
  })

  it("não é indexada", () => {
    expect(metadata.robots).toMatchObject({ index: false })
  })

  it.each([
    ["sem carrinho", null],
    ["com o carrinho vazio", { ...savedCart, items: [] }],
  ])("%s, volta para o carrinho", async (_, cart) => {
    retrieveCart.mockResolvedValue(cart)

    await expect(Checkout()).rejects.toThrow("NEXT_REDIRECT:/carrinho")
    expect(redirect).toHaveBeenCalledWith("/carrinho")
  })

  it("linha acima do estoque fresco: mensagem, Voltar ao carrinho e nada de finalizar", async () => {
    retrieveCart.mockResolvedValue(savedCart)
    // O carrinho ainda acha que há 500; o estoque lido agora é 40.
    getVariantStock.mockResolvedValue(new Map([["v1", 40]]))

    render(await Checkout())

    expect(
      screen.getByText("Ajuste as quantidades em vermelho antes de finalizar.")
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Voltar ao carrinho" })
    ).toHaveAttribute("href", "/carrinho")
    expect(
      screen.queryByRole("button", { name: "Pagar com Mercado Pago" })
    ).toBeNull()
    expect(getVariantStock).toHaveBeenCalledWith("prod_1")
  })

  it("as seções reabrem com o que o carrinho já tem", async () => {
    retrieveCart.mockResolvedValue(savedCart)

    render(await Checkout())

    const region = (name: string) => screen.getByRole("region", { name })

    expect(text(region("Contato"))).toContain("maria@example.com · 11987654321")
    expect(text(region("Comprador"))).toContain(
      "[FICTÍCIO] Doces Ltda · CNPJ 11222333000181 · Contribuinte (IE 123.456.789)"
    )
    expect(text(region("Entrega"))).toContain(
      "Avenida Paulista, 1000, Sala 2 – Bela Vista, São Paulo/SP · CEP 01310-100"
    )
    expect(text(region("Entrega"))).toContain("mesmo endereço da entrega")
    expect(text(region("Frete"))).toContain("Correios PAC — R$ 25,00")
    expect(text(region("Frete"))).toContain("Chega em até 12 dias úteis")
    expect(retrieveFreight).toHaveBeenCalledWith("cart_1")
    expect(
      screen.getByRole("button", { name: "Pagar com Mercado Pago" })
    ).toBeEnabled()
  })

  it("o resumo traz linhas, faixa de atacado, cupom e os totais do servidor", async () => {
    retrieveCart.mockResolvedValue(savedCart)

    render(await Checkout())

    const summary = text(
      screen.getByRole("complementary", { name: "Resumo do pedido" })
    )
    expect(summary).toContain("Caixa kraft")
    expect(summary).toContain("100 × R$ 2,00")
    expect(summary).toContain("faixa a partir de 100 caixas")
    expect(summary).toContain("BEMVINDO")
    const amount = (label: string) =>
      text(screen.getByText(label, { selector: "dt" }).nextElementSibling!)
    expect(amount("Subtotal")).toBe("R$ 200,00")
    expect(amount("Descontos")).toBe("− R$ 10,00")
    expect(amount("Frete")).toBe("R$ 25,00")
    expect(amount("Total")).toBe("R$ 215,00")
  })

  it("pede os endereços inteiros, com o metadata do número e do bairro", async () => {
    retrieveCart.mockResolvedValue(savedCart)

    await Checkout()

    expect(retrieveCart.mock.calls[0][1]).toEqual(
      expect.stringContaining("*shipping_address")
    )
    expect(retrieveCart.mock.calls[0][1]).toEqual(
      expect.stringContaining("*billing_address")
    )
  })

  it.each([
    [
      "unavailable",
      "Não conseguimos calcular o frete agora. Tente de novo em alguns minutos.",
    ],
    [
      "no_address",
      "Não há entrega para este endereço. Confira o CEP na seção Entrega.",
    ],
  ])("frete %s: mensagem própria", async (status, message) => {
    retrieveCart.mockResolvedValue({ ...savedCart, shipping_methods: [] })
    retrieveFreight.mockResolvedValue({ status, options: [] })

    render(await Checkout())

    expect(text(screen.getByRole("region", { name: "Frete" }))).toContain(
      message
    )
    expect(
      screen.getByRole("button", { name: "Pagar com Mercado Pago" })
    ).toBeDisabled()
  })

  it("com o frete no carrinho, o resumo não diz 'a escolher'", async () => {
    retrieveCart.mockResolvedValue(savedCart)

    render(await Checkout())

    expect(screen.queryByText("a escolher")).toBeNull()
  })

  it("cotação com outro preço: o frete salvo tem de ser confirmado de novo", async () => {
    retrieveCart.mockResolvedValue(savedCart)
    retrieveFreight.mockResolvedValue({
      status: "ok",
      options: [{ ...OPTION, amount: 31 }],
    })

    render(await Checkout())

    expect(
      screen.getByRole("button", { name: "Pagar com Mercado Pago" })
    ).toBeDisabled()
    expect(
      within(screen.getByRole("region", { name: "Frete" })).getByRole("radio")
    ).toBeChecked()
  })

  it("o CEP informado no carrinho chega preenchido no endereço", async () => {
    retrieveCart.mockResolvedValue({
      ...savedCart,
      shipping_address: {
        id: "caaddr_1",
        first_name: "[FICTÍCIO]",
        phone: "11987654321",
        postal_code: "01310100",
        province: "SP",
        country_code: "br",
      },
      billing_address: null,
      shipping_methods: [],
    })

    render(await Checkout())

    const entrega = within(screen.getByRole("region", { name: "Entrega" }))
    expect(entrega.getByLabelText("CEP")).toHaveValue("01310100")
    expect(entrega.getByLabelText("UF")).toHaveValue("SP")
  })

  it("carrinho só com contato: abre o Comprador", async () => {
    retrieveCart.mockResolvedValue({
      ...savedCart,
      metadata: {},
      shipping_address: { id: "caaddr_1", phone: "11987654321", country_code: "br" },
      billing_address: null,
      shipping_methods: [],
    })

    render(await Checkout())

    expect(
      within(screen.getByRole("region", { name: "Comprador" })).getByLabelText(
        "CPF"
      )
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Pagar com Mercado Pago" })
    ).toBeDisabled()
  })
})
