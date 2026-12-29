import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { StrictMode } from "react"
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

  it("ajuste automático recusado não é repetido e a mensagem do servidor fica", async () => {
    updateLineItem.mockRejectedValue(
      new Error(
        "Error setting up the request: Some variant does not have the required inventory."
      )
    )
    renderLine({ quantity: 12 })

    expect(
      await screen.findByText("Não há caixas suficientes em estoque.")
    ).toBeInTheDocument()
    await new Promise((resolve) => setTimeout(resolve, 500))
    expect(updateLineItem).toHaveBeenCalledTimes(1)
    expect(
      screen.getByText("Não há caixas suficientes em estoque.")
    ).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Remover" })).toBeEnabled()
  })

  it("no StrictMode o ajuste automático é salvo uma vez só", async () => {
    updateLineItem.mockReturnValue(new Promise(() => {}))
    render(
      <StrictMode>
        <CartLine
          item={{ ...item, quantity: 12 }}
          spec={spec}
          tiers={tiers}
          max={null}
        />
      </StrictMode>
    )

    await waitFor(() => expect(updateLineItem).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(updateLineItem).toHaveBeenCalledTimes(1)
  })

  describe("linha esgotada (max 0)", () => {
    const renderSoldOut = (line: Partial<CartLineItem> = {}) =>
      render(
        <CartLine
          item={{ ...item, quantity: 20, total: 50, ...line }}
          spec={spec}
          tiers={tiers}
          max={0}
        />
      )

    it("diminuir não chama o servidor e mostra Esgotado", async () => {
      renderSoldOut()

      fireEvent.click(
        screen.getByRole("button", { name: "Diminuir quantidade" })
      )

      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(updateLineItem).not.toHaveBeenCalled()
      expect(screen.getByText("Esgotado")).toBeInTheDocument()
      expect(screen.queryByText(/Disponível: 0/)).not.toBeInTheDocument()
      expect(quantity()).toHaveValue("20")
      expect(screen.getByRole("button", { name: "Remover" })).toBeEnabled()
    })

    it("digitar uma quantidade não chama o servidor", async () => {
      renderSoldOut()

      fireEvent.change(quantity(), { target: { value: "15" } })
      fireEvent.blur(quantity())

      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(updateLineItem).not.toHaveBeenCalled()
      expect(screen.getByText("Esgotado")).toBeInTheDocument()
    })

    it("o ajuste automático da montagem não chama o servidor", async () => {
      renderSoldOut({ quantity: 12 })

      await new Promise((resolve) => setTimeout(resolve, 100))
      expect(updateLineItem).not.toHaveBeenCalled()
      expect(screen.getByText("Esgotado")).toBeInTheDocument()
    })
  })

  it("Remover chama deleteLineItem e atualiza a página", async () => {
    deleteLineItem.mockResolvedValue(undefined)
    renderLine()

    fireEvent.click(screen.getByRole("button", { name: "Remover" }))

    await waitFor(() => expect(deleteLineItem).toHaveBeenCalledWith("line_1"))
    await waitFor(() => expect(refresh).toHaveBeenCalled())
  })
})
