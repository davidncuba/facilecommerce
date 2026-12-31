import { render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const retrieveCart = vi.fn()

vi.mock("server-only", () => ({}))
vi.mock("@lib/data/cart", () => ({
  retrieveCart: (...args: unknown[]) => retrieveCart(...args),
}))
vi.mock("@lib/data/products", () => ({
  listProducts: async () => ({ response: { products: [] } }),
}))
vi.mock("@lib/yespack/line-rules", () => ({
  loadLineRules: async () => ({ specs: new Map(), stock: new Map() }),
}))
vi.mock("@lib/yespack/wholesale", () => ({
  getVariantTiers: async () => new Map(),
}))
vi.mock("@modules/yespack/cart/actions", () => ({}))
vi.mock("@modules/yespack/checkout/actions", () => ({}))
vi.mock("@lib/data/freight", () => ({
  retrieveFreight: async () => ({ status: "no_address", options: [] }),
}))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }),
}))

const { default: Carrinho } = await import("../carrinho/page")

const PAYMENT_FAILED = "Não foi possível concluir o pagamento. Tente de novo."
const ORDER_FAILED = "Não foi possível criar o pedido. Tente de novo."

const cartWithItem = {
  id: "cart_1",
  items: [
    {
      id: "item_1",
      product_id: "prod_1",
      variant_id: "v1",
      product_title: "Caixa kraft",
      product_handle: "caixa-kraft",
      variant_title: "15×15×5",
      quantity: 100,
      unit_price: 2,
      total: 200,
      created_at: "2026-12-29T10:00:00Z",
      metadata: {},
    },
  ],
  promotions: [],
  item_subtotal: 200,
  discount_total: 0,
}

const renderCart = async (error?: string | string[]) =>
  render(
    await Carrinho({
      searchParams: Promise.resolve(error === undefined ? {} : { error }),
    })
  )

describe("página do carrinho", () => {
  beforeEach(() => {
    retrieveCart.mockReset()
    retrieveCart.mockResolvedValue(cartWithItem)
  })

  it("?error=payment_failed mostra a mensagem do pagamento", async () => {
    await renderCart("payment_failed")

    expect(screen.getByRole("alert")).toHaveTextContent(PAYMENT_FAILED)
    expect(screen.getByText("Caixa kraft")).toBeInTheDocument()
  })

  it("?error=order_failed mostra a mensagem do pedido", async () => {
    await renderCart("order_failed")

    expect(screen.getByRole("alert")).toHaveTextContent(ORDER_FAILED)
  })

  it("mostra a mensagem também com o carrinho vazio", async () => {
    retrieveCart.mockResolvedValue(null)

    await renderCart("order_failed")

    expect(screen.getByRole("alert")).toHaveTextContent(ORDER_FAILED)
    expect(screen.getByText("Seu carrinho está vazio.")).toBeInTheDocument()
  })

  it("o total só leva frete com uma entrega escolhida", async () => {
    retrieveCart.mockResolvedValue({
      ...cartWithItem,
      shipping_address: { postal_code: "01310100" },
      shipping_methods: [{ shipping_option_id: "so_1", amount: 25 }],
      shipping_total: 25,
    })

    await renderCart()

    const amount = (label: string) =>
      screen.getByText(label).nextElementSibling?.textContent?.replace(/\s/g, " ")
    expect(amount("Total")).toBe("R$ 225,00")
    expect(screen.getByRole("textbox", { name: "CEP" })).toHaveValue("01310100")
  })

  it("sem cupom, mudar a quantidade não repete o formulário de cupom", async () => {
    const page = () => Carrinho({ searchParams: Promise.resolve({}) })
    const { rerender } = render(await page())

    for (const quantity of [150, 200]) {
      retrieveCart.mockResolvedValue({
        ...cartWithItem,
        items: [{ ...cartWithItem.items[0], quantity }],
      })
      rerender(await page())
    }

    expect(screen.getAllByRole("textbox", { name: "Cupom" })).toHaveLength(1)
    expect(screen.getAllByRole("textbox", { name: "CEP" })).toHaveLength(1)
  })

  it.each([undefined, "outro", "<b>x</b>", ["payment_failed", "x"]])(
    "error=%s não mostra mensagem",
    async (error) => {
      await renderCart(error)

      expect(screen.queryByRole("alert")).toBeNull()
      expect(screen.queryByText(PAYMENT_FAILED)).toBeNull()
      expect(screen.queryByText(ORDER_FAILED)).toBeNull()
    }
  )
})
