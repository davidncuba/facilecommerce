import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import LojaError from "../error"

describe("erro da loja", () => {
  it("mostra o aviso em português e Tentar de novo chama reset", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    const reset = vi.fn()
    render(<LojaError error={new Error("fetch failed")} reset={reset} />)

    expect(
      screen.getByRole("heading", { name: "Algo deu errado" })
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }))
    expect(reset).toHaveBeenCalledTimes(1)
    error.mockRestore()
  })
})
