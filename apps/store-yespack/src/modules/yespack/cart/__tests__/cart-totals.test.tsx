import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import CartTotals, { CHECKOUT_HREF } from "../cart-totals"

const BLOCKED = "Ajuste as quantidades em vermelho antes de finalizar."

describe("CartTotals", () => {
  it("o total é o subtotal dos itens menos os descontos, sem frete", () => {
    render(<CartTotals subtotal={100} discount={10} blocked={false} />)

    const total = screen.getByText("Total").nextElementSibling
    expect(total?.textContent?.replace(/\s/g, " ")).toBe("R$ 90,00")
  })

  it("sem bloqueio, Finalizar compra leva ao checkout", () => {
    render(<CartTotals subtotal={100} discount={0} blocked={false} />)

    expect(
      screen.getByRole("link", { name: "Finalizar compra" })
    ).toHaveAttribute("href", CHECKOUT_HREF)
    expect(screen.queryByText(BLOCKED)).not.toBeInTheDocument()
  })

  it("com linha acima do estoque, Finalizar compra fica desligado e diz por quê", () => {
    render(<CartTotals subtotal={100} discount={0} blocked />)

    expect(
      screen.queryByRole("link", { name: "Finalizar compra" })
    ).not.toBeInTheDocument()
    const button = screen.getByRole("button", { name: "Finalizar compra" })
    expect(button).toBeDisabled()
    expect(button).toHaveAccessibleDescription(BLOCKED)
    expect(screen.getByText(BLOCKED)).toBeInTheDocument()
  })
})
