import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { BuyVariant } from "../buy-state"

const addToCart = vi.fn()
const retrieveCart = vi.fn()
const toast = { success: vi.fn(), error: vi.fn() }

vi.mock("@lib/data/cart", () => ({
  addToCart: (...args: unknown[]) => addToCart(...args),
  retrieveCart: (...args: unknown[]) => retrieveCart(...args),
}))
vi.mock("@facilecommerce/ui/components/sonner", () => ({ toast }))

const { default: BuyBox } = await import("../buy-box")

const spec = {
  minQuantity: 10,
  stepQuantity: 5,
  productionDays: 7,
  material: "Papel cartão",
  color: "Branca",
  windowType: null,
  grammageGsm: 300,
  assembled: { length: 15, width: 12, height: 4 },
  shipping: null,
}

const tiers = [
  { minQuantity: 50, maxQuantity: 199, unitAmount: 2.25 },
  { minQuantity: 200, maxQuantity: null, unitAmount: 2.05 },
]

const branca: BuyVariant = {
  id: "variant_branca",
  title: "Branca",
  price: 2.5,
  available: null,
  spec,
  tiers,
}

const kraft: BuyVariant = {
  id: "variant_kraft",
  title: "Kraft",
  price: 2.8,
  available: null,
  spec: { ...spec, minQuantity: 20, stepQuantity: 10, color: "Kraft" },
  tiers,
}

const quantity = () => screen.getByRole("textbox", { name: "Quantidade" })

const type = (value: string) => {
  fireEvent.change(quantity(), { target: { value } })
  fireEvent.blur(quantity())
}

const addButton = () =>
  screen.getByRole("button", { name: /Adicionar ao carrinho|Esgotado/ })

describe("BuyBox", () => {
  beforeEach(() => {
    addToCart.mockReset()
    retrieveCart.mockReset()
    retrieveCart.mockResolvedValue(null)
    toast.success.mockReset()
    toast.error.mockReset()
  })

  it("começa no mínimo da variante", () => {
    render(<BuyBox title="Caixa para brigadeiro" variants={[branca]} />)

    expect(quantity()).toHaveValue("10")
    // a medida aparece no topo e na linha das especificações
    expect(screen.getAllByText("15×12×4 cm")).toHaveLength(2)
  })

  it("digitar fora do múltiplo mostra a regra do servidor e sobe para o múltiplo", () => {
    render(<BuyBox title="Caixa para brigadeiro" variants={[branca]} />)

    type("12")

    expect(
      screen.getByText("Este produto é vendido em múltiplos de 5 caixas.")
    ).toBeInTheDocument()
    expect(quantity()).toHaveValue("15")
  })

  it("digitar abaixo do mínimo mostra a regra do mínimo", () => {
    render(<BuyBox title="Caixa para brigadeiro" variants={[branca]} />)

    type("3")

    expect(
      screen.getByText("A quantidade mínima deste produto é 10 caixas.")
    ).toBeInTheDocument()
    expect(quantity()).toHaveValue("10")
  })

  it("apagar a quantidade volta ao mínimo e avisa", () => {
    render(<BuyBox title="Caixa para brigadeiro" variants={[branca]} />)

    type("")

    expect(
      screen.getByText("A quantidade mínima deste produto é 10 caixas.")
    ).toBeInTheDocument()
    expect(quantity()).toHaveValue("10")
  })

  it("digitar acima do disponível avisa quantas caixas há", () => {
    render(
      <BuyBox
        title="Caixa para brigadeiro"
        variants={[{ ...branca, available: 32 }]}
      />
    )

    type("1.000")

    expect(screen.getByText("Disponível: 30 caixas.")).toBeInTheDocument()
    expect(quantity()).toHaveValue("30")
  })

  it("adiciona a quantidade escolhida na região do Brasil", async () => {
    addToCart.mockResolvedValue(undefined)
    render(<BuyBox title="Caixa para brigadeiro" variants={[branca]} />)

    type("50")
    fireEvent.click(addButton())

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Adicionado ao carrinho.")
    )
    expect(addToCart).toHaveBeenCalledWith({
      variantId: "variant_branca",
      quantity: 50,
      countryCode: "br",
    })
  })

  it("recusa do servidor aparece no toast e perto do seletor, sem mexer na quantidade", async () => {
    addToCart.mockRejectedValue(
      new Error("A quantidade mínima deste produto é 10 caixas.")
    )
    render(<BuyBox title="Caixa para brigadeiro" variants={[branca]} />)

    fireEvent.click(addButton())

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "A quantidade mínima deste produto é 10 caixas."
      )
    )
    expect(
      screen.getByText("A quantidade mínima deste produto é 10 caixas.")
    ).toBeInTheDocument()
    expect(quantity()).toHaveValue("10")
  })

  it("esgotado desliga o botão e mostra Esgotado", () => {
    render(
      <BuyBox
        title="Caixa para brigadeiro"
        variants={[{ ...branca, available: 7 }]}
      />
    )

    expect(addButton()).toBeDisabled()
    expect(addButton()).toHaveTextContent("Esgotado")
    expect(screen.queryByRole("textbox", { name: "Quantidade" })).toBeNull()
  })

  it("com o estoque todo no carrinho, avisa em vez de dizer esgotado", () => {
    render(
      <BuyBox
        title="Caixa para brigadeiro"
        variants={[{ ...branca, available: 32, inCart: 30 }]}
      />
    )

    expect(
      screen.getByText(
        "Você já tem 30 caixas no carrinho. Não há mais disponível."
      )
    ).toBeInTheDocument()
    expect(addButton()).toBeDisabled()
    expect(addButton()).not.toHaveTextContent("Esgotado")
    expect(screen.queryByRole("textbox", { name: "Quantidade" })).toBeNull()
  })

  it("depois de adicionar, recalcula o que sobra com o carrinho do servidor", async () => {
    addToCart.mockResolvedValue(undefined)
    retrieveCart.mockResolvedValue({
      items: [{ variant_id: "variant_branca", quantity: 30 }],
    })
    render(
      <BuyBox
        title="Caixa para brigadeiro"
        variants={[{ ...branca, available: 32 }]}
      />
    )

    type("30")
    fireEvent.click(addButton())

    expect(
      await screen.findByText(
        "Você já tem 30 caixas no carrinho. Não há mais disponível."
      )
    ).toBeInTheDocument()
    expect(addButton()).toBeDisabled()
  })

  it("trocar a variante volta ao mínimo dela", () => {
    render(<BuyBox title="Caixa para brigadeiro" variants={[branca, kraft]} />)

    type("50")
    expect(quantity()).toHaveValue("50")

    fireEvent.click(screen.getByRole("radio", { name: "Kraft" }))

    expect(quantity()).toHaveValue("20")
  })

  it("com 50 caixas, a faixa de atacado fica marcada", () => {
    render(<BuyBox title="Caixa para brigadeiro" variants={[branca]} />)

    type("50")

    const active = screen
      .getByRole("table")
      .querySelector('[aria-current="true"]')
    expect(active).toHaveTextContent("50 a 199")
    expect(screen.getByText(/Total estimado/)).toHaveTextContent(/112,50/)
  })

  it("sem faixas não há tabela nem barra", () => {
    const { container } = render(
      <BuyBox
        title="Caixa para brigadeiro"
        variants={[{ ...branca, tiers: [] }]}
      />
    )

    expect(screen.queryByRole("table")).toBeNull()
    expect(
      container.querySelector('[data-slot="wholesale-progress"]')
    ).toBeNull()
  })
})
