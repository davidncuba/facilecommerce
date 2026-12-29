import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { CartLineItem } from "../cart-line"

const updateLineItem = vi.fn()
const deleteLineItem = vi.fn()
const refresh = vi.fn()

vi.mock("@lib/data/cart", () => ({
  updateLineItem: (...args: unknown[]) => updateLineItem(...args),
  deleteLineItem: (...args: unknown[]) => deleteLineItem(...args),
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }))

const { default: CartLine } = await import("../cart-line")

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
  { minQuantity: 1, maxQuantity: 49, unitAmount: 2.5 },
  { minQuantity: 50, maxQuantity: null, unitAmount: 2.25 },
]

const item: CartLineItem = {
  id: "line_1",
  product_title: "Caixa para brigadeiro",
  product_handle: "caixa-brigadeiro",
  variant_title: "Branca",
  thumbnail: undefined,
  quantity: 10,
  unit_price: 2.5,
  total: 25,
  metadata: null,
}

const quantity = () => screen.getByRole("textbox", { name: "Quantidade" })

const renderLine = (line: Partial<CartLineItem> = {}) =>
  render(
    <CartLine
      item={{ ...item, ...line }}
      spec={spec}
      tiers={tiers}
      max={null}
    />
  )

describe("CartLine", () => {
  beforeEach(() => {
    updateLineItem.mockReset()
    deleteLineItem.mockReset()
    refresh.mockReset()
  })

  it("mostra o selo atacado quando a linha está numa faixa", () => {
    renderLine({
      quantity: 50,
      unit_price: 2.25,
      total: 112.5,
      metadata: { wholesale_tier_min_quantity: 50 },
    })

    expect(screen.getByText("atacado")).toBeInTheDocument()
  })

  it("sem faixa na linha, não mostra o selo", () => {
    renderLine()

    expect(screen.queryByText("atacado")).not.toBeInTheDocument()
  })

  it("recusa do servidor mostra a mensagem e volta à quantidade anterior", async () => {
    updateLineItem.mockRejectedValue(
      new Error("Este produto é vendido em múltiplos de 5 caixas.")
    )
    renderLine()

    fireEvent.click(screen.getByRole("button", { name: "Aumentar quantidade" }))

    expect(
      await screen.findByText(
        "Este produto é vendido em múltiplos de 5 caixas."
      )
    ).toBeInTheDocument()
    expect(updateLineItem).toHaveBeenCalledWith({
      lineId: "line_1",
      quantity: 15,
    })
    expect(quantity()).toHaveValue("10")
    expect(refresh).not.toHaveBeenCalled()
  })

  it("durante a atualização o seletor fica pendente", async () => {
    updateLineItem.mockReturnValue(new Promise(() => {}))
    renderLine()

    fireEvent.click(screen.getByRole("button", { name: "Aumentar quantidade" }))

    await waitFor(() => expect(quantity()).toBeDisabled())
    expect(quantity()).toHaveValue("15")
    expect(screen.getByRole("button", { name: "Remover" })).toBeEnabled()
  })

  it("quantidade fora do múltiplo é ajustada com o aviso do servidor", async () => {
    updateLineItem.mockResolvedValue(undefined)
    renderLine({ quantity: 12 })

    await waitFor(() =>
      expect(updateLineItem).toHaveBeenCalledWith({
        lineId: "line_1",
        quantity: 15,
      })
    )
    expect(
      screen.getByText("Este produto é vendido em múltiplos de 5 caixas.")
    ).toBeInTheDocument()
  })

  it("quantidade abaixo do mínimo é ajustada com o aviso do servidor", async () => {
    updateLineItem.mockResolvedValue(undefined)
    renderLine({ quantity: 1 })

    await waitFor(() =>
      expect(updateLineItem).toHaveBeenCalledWith({
        lineId: "line_1",
        quantity: 10,
      })
    )
    expect(
      screen.getByText("A quantidade mínima deste produto é 10 caixas.")
    ).toBeInTheDocument()
  })

  it("Remover chama deleteLineItem e atualiza a página", async () => {
    deleteLineItem.mockResolvedValue(undefined)
    renderLine()

    fireEvent.click(screen.getByRole("button", { name: "Remover" }))

    await waitFor(() => expect(deleteLineItem).toHaveBeenCalledWith("line_1"))
    await waitFor(() => expect(refresh).toHaveBeenCalled())
  })
})
