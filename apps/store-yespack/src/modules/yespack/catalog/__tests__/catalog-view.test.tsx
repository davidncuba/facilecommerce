import { render, screen, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import type { ProductCardData } from "../product-card-data"

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }))

const { default: CatalogView } = await import("../catalog-view")
const { CHOSEN, CHOSEN_GROUPS, EMPTY, GROUPS } = await import("./fixtures")

const card: ProductCardData = {
  href: "/produto/caixa-brigadeiro",
  title: "Caixa para brigadeiro",
  imageUrl: null,
  imageAlt: "Caixa para brigadeiro",
  price: 2.5,
  soldOut: false,
}

const UNAVAILABLE = "A busca está indisponível agora"

describe("CatalogView", () => {
  it("com a busca: um h1, o painel, a ordem e a grade", () => {
    render(
      <CatalogView
        title="Todos os produtos"
        basePath="/produtos"
        result={{
          kind: "search",
          catalog: { items: [card], page: 1, totalPages: 1 },
          total: 1,
          facets: GROUPS,
          filters: EMPTY,
        }}
      />
    )

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1)
    expect(screen.getAllByRole("group", { name: "Material" }).length).toBe(1)
    expect(
      screen.getByRole("combobox", { name: "Ordenar por" })
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: /Caixa para brigadeiro/ })
    ).toBeInTheDocument()
    expect(screen.queryByText(UNAVAILABLE)).not.toBeInTheDocument()
  })

  it("sem resultado: mensagem, Limpar filtros e Ver todos os produtos", () => {
    render(
      <CatalogView
        title="Caixas"
        basePath="/categoria/caixas"
        hideCategory
        result={{
          kind: "search",
          catalog: { items: [], page: 1, totalPages: 1 },
          total: 0,
          facets: CHOSEN_GROUPS,
          filters: CHOSEN,
        }}
      />
    )

    const empty = screen.getByRole("status")
    expect(empty).toHaveTextContent("Nenhum produto encontrado")
    expect(
      within(empty).getByRole("link", { name: "Limpar filtros" })
    ).toHaveAttribute("href", "/categoria/caixas")
    expect(
      within(empty).getByRole("link", { name: "Ver todos os produtos" })
    ).toHaveAttribute("href", "/produtos")
  })

  it("busca fora do ar: a grade da 2b com o aviso, sem o painel", () => {
    render(
      <CatalogView
        title="Todos os produtos"
        basePath="/produtos"
        result={{
          kind: "fallback",
          catalog: { items: [card], page: 1, totalPages: 2 },
        }}
      />
    )

    expect(screen.getByRole("alert")).toHaveTextContent(UNAVAILABLE)
    expect(
      screen.getByRole("link", { name: /Caixa para brigadeiro/ })
    ).toBeInTheDocument()
    expect(screen.queryByRole("group")).not.toBeInTheDocument()
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: /Filtrar/ })
    ).not.toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Próxima" })).toHaveAttribute(
      "href",
      "/produtos?page=2"
    )
  })
})
