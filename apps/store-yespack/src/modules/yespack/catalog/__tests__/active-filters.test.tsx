import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import ActiveFilters from "../active-filters"
import { CHOSEN, CHOSEN_GROUPS, EMPTY, GROUPS } from "./fixtures"

describe("ActiveFilters", () => {
  it("mostra um chip por valor escolhido, com o rótulo", () => {
    render(
      <ActiveFilters
        basePath="/produtos"
        filters={CHOSEN}
        groups={CHOSEN_GROUPS}
      />
    )

    expect(screen.getByText("Kraft")).toBeInTheDocument()
    expect(screen.getByText("Com visor")).toBeInTheDocument()
    expect(screen.queryByText("Duplex")).not.toBeInTheDocument()
  })

  it("o X remove só aquele valor", () => {
    render(
      <ActiveFilters
        basePath="/produtos"
        filters={{ ...CHOSEN, material: ["kraft", "duplex"] }}
        groups={{
          ...CHOSEN_GROUPS,
          material: CHOSEN_GROUPS.material.map((o) => ({
            ...o,
            selected: true,
          })),
        }}
      />
    )

    expect(
      screen.getByRole("link", { name: "Remover filtro Kraft" })
    ).toHaveAttribute("href", "/produtos?material=duplex&visor=com-visor")
  })

  it("Limpar filtros volta ao basePath mantendo a busca", () => {
    render(
      <ActiveFilters
        basePath="/produtos"
        filters={{ ...CHOSEN, q: "ovo", ordem: "relevancia" }}
        groups={CHOSEN_GROUPS}
      />
    )

    expect(screen.getByRole("link", { name: "Limpar filtros" })).toHaveAttribute(
      "href",
      "/produtos?q=ovo"
    )
  })

  it("sem filtros escolhidos não mostra nada", () => {
    const { container } = render(
      <ActiveFilters basePath="/produtos" filters={EMPTY} groups={GROUPS} />
    )

    expect(container).toBeEmptyDOMElement()
  })
})
