import { fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const push = vi.fn()
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }))

const { default: HeaderSearch } = await import("../header-search")

const search = (text: string) => {
  fireEvent.change(screen.getByRole("searchbox", { name: "Buscar produtos" }), {
    target: { value: text },
  })
  fireEvent.submit(screen.getByRole("search"))
}

describe("HeaderSearch", () => {
  beforeEach(() => {
    push.mockReset()
  })

  it("enviar navega para /produtos?q=", () => {
    render(<HeaderSearch />)

    search("ovo")

    expect(push).toHaveBeenCalledWith("/produtos?q=ovo")
  })

  it("leva o texto sem os espaços das pontas e codificado", () => {
    render(<HeaderSearch />)

    search("  ovo de colher ")

    expect(push).toHaveBeenCalledWith("/produtos?q=ovo+de+colher")
  })

  it("enviar vazio não navega", () => {
    render(<HeaderSearch />)

    search("   ")

    expect(push).not.toHaveBeenCalled()
  })

  it("sem JS, o formulário vai para /produtos com o campo q", () => {
    render(<HeaderSearch />)

    expect(screen.getByRole("search")).toHaveAttribute("action", "/produtos")
    expect(screen.getByRole("searchbox")).toHaveAttribute("name", "q")
  })

  it("no celular, o ícone abre o campo", () => {
    render(<HeaderSearch />)

    const toggle = screen.getByRole("button", { name: "Abrir busca" })
    expect(toggle).toHaveAttribute("aria-expanded", "false")
    fireEvent.click(toggle)

    expect(toggle).toHaveAttribute("aria-expanded", "true")
    expect(screen.getByRole("searchbox")).toHaveFocus()
  })
})
