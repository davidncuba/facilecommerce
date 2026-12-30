import { render, screen, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const retrieveCart = vi.fn()
const listCartShippingMethods = vi.fn()
const getVariantStock = vi.fn()
const getProductSpecs = vi.fn()
const redirect = vi.fn((to: string) => {
  throw new Error(`NEXT_REDIRECT:${to}`)
})

vi.mock("server-only", () => ({}))
vi.mock("@lib/data/cart", () => ({
  retrieveCart: (...args: unknown[]) => retrieveCart(...args),
}))
vi.mock("@lib/data/fulfillment", () => ({
  listCartShippingMethods: (...args: unknown[]) =>
    listCartShippingMethods(...args),
}))
vi.mock("@lib/yespack/variant-stock", () => ({
  getVariantStock: (id: string) => getVariantStock(id),
}))
vi.mock("@lib/yespack/specs", () => ({
  getProductSpecs: (id: string) => getProductSpecs(id),
}))
vi.mock("@modules/yespack/checkout/actions", () => ({}))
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
  id: "so_test",
  name: "Entrega de teste [FICTÍCIO]",
  amount: 25,
  metadata: { delivery_days: 5 },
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
    listCartShippingMethods.mockReset().mockResolvedValue([OPTION])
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
    expect(text(region("Frete"))).toContain(
      "Entrega de teste [FICTÍCIO] — R$ 25,00"
    )
    expect(text(region("Frete"))).toContain("Prazo: 12 dias úteis")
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
      "falha ao carregar as opções",
      null,
      "Não foi possível carregar as opções de frete. Recarregue a página.",
    ],
    [
      "nenhuma opção para o endereço",
      [],
      "Não há entrega para este endereço. Confira o CEP na seção Entrega.",
    ],
  ])("frete com %s: mensagem própria", async (_case, options, message) => {
    retrieveCart.mockResolvedValue({ ...savedCart, shipping_methods: [] })
    listCartShippingMethods.mockResolvedValue(options)

    render(await Checkout())

    expect(text(screen.getByRole("region", { name: "Frete" }))).toContain(
      message
    )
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
