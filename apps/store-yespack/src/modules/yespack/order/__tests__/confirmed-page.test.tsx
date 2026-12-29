import { render, screen, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const retrieveConfirmedOrder = vi.fn()
const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND")
})

vi.mock("@lib/data/order-confirmation", () => ({
  retrieveConfirmedOrder: (id: string) => retrieveConfirmedOrder(id),
}))
vi.mock("next/navigation", () => ({ notFound: () => notFound() }))

const { default: Page, metadata } = await import(
  "../../../../app/(loja)/pedido/[id]/confirmado/page"
)

const order = {
  id: "order_1",
  display_id: 42,
  email: "maria@example.com",
  items: [
    {
      id: "item_1",
      product_title: "Caixa kraft",
      variant_title: "15×15×5",
      quantity: 100,
      unit_price: 2,
      total: 200,
      created_at: "2026-12-29T10:00:00Z",
      metadata: {},
    },
  ],
  item_subtotal: 200,
  discount_total: 0,
  shipping_total: 25,
  total: 225,
  shipping_methods: [{ id: "sm_1", name: "Entrega de teste [FICTÍCIO]" }],
  shipping_address: {
    first_name: "[FICTÍCIO]",
    last_name: "Maria Souza",
    company: "[FICTÍCIO] Doces Ltda",
    address_1: "Avenida Paulista",
    address_2: "Sala 2",
    city: "São Paulo",
    province: "sp",
    postal_code: "01310100",
    metadata: { number: "1000", neighborhood: "Bela Vista" },
  },
}

const text = () => document.body.textContent?.replace(/\s/g, " ") ?? ""

const renderPage = async (id = "order_1") =>
  render(await Page({ params: Promise.resolve({ id }) }))

describe("página /pedido/[id]/confirmado", () => {
  beforeEach(() => {
    retrieveConfirmedOrder.mockReset().mockResolvedValue({
      order,
      document: { type: "pj", masked: "••.•••.•••/•••1-81" },
    })
    notFound.mockClear()
  })

  it("não é indexada", () => {
    expect(metadata.robots).toMatchObject({ index: false })
  })

  it("mostra o número, o e-mail e o aviso da confirmação", async () => {
    await renderPage()

    expect(retrieveConfirmedOrder).toHaveBeenCalledWith("order_1")
    expect(text()).toContain("Pedido nº 42")
    expect(text()).toContain("maria@example.com")
    expect(text()).toContain("Você vai receber a confirmação por e-mail")
  })

  it("mostra itens com quantidade e preço, frete e total", async () => {
    await renderPage()

    const item = screen.getByRole("listitem")
    expect(within(item).getByText("Caixa kraft")).toBeInTheDocument()
    expect(item.textContent?.replace(/\s/g, " ")).toContain("100 × R$ 2,00")
    expect(item.textContent?.replace(/\s/g, " ")).toContain("R$ 200,00")
    expect(text()).toContain("Entrega de teste [FICTÍCIO]")
    expect(text()).toContain("FreteR$ 25,00")
    expect(text()).toContain("TotalR$ 225,00")
  })

  it("mostra o endereço de entrega com número e bairro", async () => {
    await renderPage()

    expect(text()).toContain("[FICTÍCIO] Maria Souza")
    expect(text()).toContain("[FICTÍCIO] Doces Ltda")
    expect(text()).toContain("Avenida Paulista, 1000")
    expect(text()).toContain("Sala 2")
    expect(text()).toContain("Bela Vista")
    expect(text()).toContain("São Paulo/SP")
    expect(text()).toContain("CEP 01310-100")
  })

  it("mostra o documento só mascarado", async () => {
    await renderPage()

    expect(text()).toContain("CNPJ••.•••.•••/•••1-81")
  })

  it("sem o documento, a linha não aparece", async () => {
    retrieveConfirmedOrder.mockResolvedValue({ order, document: null })

    await renderPage()

    expect(text()).not.toContain("CPF")
    expect(text()).not.toContain("CNPJ")
  })

  it("pedido inexistente → notFound()", async () => {
    retrieveConfirmedOrder.mockResolvedValue(null)

    await expect(renderPage("order_x")).rejects.toThrow("NEXT_NOT_FOUND")
    expect(notFound).toHaveBeenCalled()
  })
})
