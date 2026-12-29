import { render, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import FiltersPanel from "../filters-panel"
import { CHOSEN, CHOSEN_GROUPS, EMPTY, GROUPS } from "./fixtures"

describe("FiltersPanel", () => {
  it("mostra os grupos com as contagens", () => {
    render(<FiltersPanel basePath="/produtos" filters={EMPTY} groups={GROUPS} />)

    for (const title of ["Categoria", "Medida", "Material", "Cor", "Visor"]) {
      expect(screen.getByRole("group", { name: title })).toBeInTheDocument()
    }
    const material = screen.getByRole("group", { name: "Material" })
    expect(
      within(material).getByRole("link", { name: "Kraft (7)" })
    ).toBeInTheDocument()
  })

  it("marcar um valor gera o link com o parâmetro", () => {
    render(<FiltersPanel basePath="/produtos" filters={EMPTY} groups={GROUPS} />)

    expect(screen.getByRole("link", { name: "Kraft (7)" })).toHaveAttribute(
      "href",
      "/produtos?material=kraft"
    )
  })

  it("um valor escolhido desmarca e outro soma ao grupo", () => {
    render(
      <FiltersPanel
        basePath="/produtos"
        filters={CHOSEN}
        groups={CHOSEN_GROUPS}
      />
    )

    const kraft = screen.getByRole("link", { name: /^Kraft \(7\)/ })
    expect(kraft).toHaveAttribute("aria-current", "true")
    expect(kraft).toHaveAttribute("href", "/produtos?visor=com-visor")
    expect(screen.getByRole("link", { name: "Duplex (4)" })).toHaveAttribute(
      "href",
      "/produtos?material=kraft&material=duplex&visor=com-visor"
    )
  })

  it("mantém a busca e a ordem e volta para a página 1", () => {
    render(
      <FiltersPanel
        basePath="/produtos"
        filters={{ ...EMPTY, q: "ovo", ordem: "menor-preco", page: 3 }}
        groups={GROUPS}
      />
    )

    expect(screen.getByRole("link", { name: "Kraft (7)" })).toHaveAttribute(
      "href",
      "/produtos?q=ovo&material=kraft&ordem=menor-preco"
    )
  })

  it("na categoria não mostra o grupo Categoria", () => {
    render(
      <FiltersPanel
        basePath="/categoria/caixas"
        filters={EMPTY}
        groups={GROUPS}
        hideCategory
      />
    )

    expect(
      screen.queryByRole("group", { name: "Categoria" })
    ).not.toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Kraft (7)" })).toHaveAttribute(
      "href",
      "/categoria/caixas?material=kraft"
    )
  })

  it("grupo sem valores não aparece", () => {
    render(
      <FiltersPanel
        basePath="/produtos"
        filters={EMPTY}
        groups={{ ...GROUPS, color: [] }}
      />
    )

    expect(screen.queryByRole("group", { name: "Cor" })).not.toBeInTheDocument()
  })
})
