import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import FiltersSheet from "../filters-sheet"

describe("FiltersSheet", () => {
  it("o botão mostra quantos filtros estão escolhidos e abre o painel", () => {
    render(
      <FiltersSheet chosen={2} total={5}>
        <p>grupos</p>
      </FiltersSheet>
    )

    expect(screen.queryByText("grupos")).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Filtrar (2)" }))

    const dialog = screen.getByRole("dialog")
    expect(dialog).toHaveTextContent("grupos")
    expect(
      screen.getByRole("button", { name: "Ver 5 produtos" })
    ).toBeInTheDocument()
  })

  it("sem filtros o botão é só Filtrar", () => {
    render(
      <FiltersSheet chosen={0} total={1}>
        <p>grupos</p>
      </FiltersSheet>
    )

    fireEvent.click(screen.getByRole("button", { name: "Filtrar" }))
    expect(
      screen.getByRole("button", { name: "Ver 1 produto" })
    ).toBeInTheDocument()
  })

  it("Ver N produtos fecha o painel", () => {
    render(
      <FiltersSheet chosen={1} total={5}>
        <p>grupos</p>
      </FiltersSheet>
    )

    fireEvent.click(screen.getByRole("button", { name: "Filtrar (1)" }))
    fireEvent.click(screen.getByRole("button", { name: "Ver 5 produtos" }))

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  })
})
