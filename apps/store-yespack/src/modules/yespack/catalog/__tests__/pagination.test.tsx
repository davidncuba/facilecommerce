import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import Pagination from "../pagination"
import { EMPTY } from "./fixtures"

describe("Pagination", () => {
  it("preserva os filtros nos links", () => {
    render(
      <Pagination
        basePath="/produtos"
        filters={{
          ...EMPTY,
          q: "ovo",
          material: ["kraft"],
          ordem: "relevancia",
          page: 2,
        }}
        totalPages={3}
      />
    )

    expect(screen.getByRole("link", { name: "Anterior" })).toHaveAttribute(
      "href",
      "/produtos?q=ovo&material=kraft"
    )
    expect(screen.getByRole("link", { name: "Próxima" })).toHaveAttribute(
      "href",
      "/produtos?q=ovo&material=kraft&page=3"
    )
    expect(screen.getByText("Página 2 de 3")).toBeInTheDocument()
  })

  it("sem filtros fica como na 2b", () => {
    render(
      <Pagination
        basePath="/categoria/caixas"
        filters={{ ...EMPTY, page: 1 }}
        totalPages={2}
      />
    )

    expect(screen.getByRole("link", { name: "Próxima" })).toHaveAttribute(
      "href",
      "/categoria/caixas?page=2"
    )
  })

  it("com uma página só, não aparece", () => {
    const { container } = render(
      <Pagination basePath="/produtos" filters={EMPTY} totalPages={1} />
    )

    expect(container).toBeEmptyDOMElement()
  })
})
