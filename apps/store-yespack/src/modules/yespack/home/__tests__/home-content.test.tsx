import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import HomeContent, { HOME_HEADING } from "../home-content"
import type { HomeData } from "../load-home"

const base: HomeData = {
  featured: null,
  categories: [{ handle: "docinhos", name: "Docinhos" }],
  tiers: [],
  example: null,
}

const card = {
  href: "/produto/caixa",
  title: "Caixa",
  imageUrl: null,
  imageAlt: "Caixa",
  price: 2.5,
  soldOut: false,
}

describe("HomeContent", () => {
  it.each([
    ["sem destaque", base],
    [
      "com destaque vazio",
      { ...base, featured: { title: "Páscoa", items: [] } },
    ],
    [
      "com destaque",
      { ...base, featured: { title: "Páscoa 2027", items: [card] } },
    ],
  ])("tem exatamente um h1 (%s)", (_, data) => {
    render(<HomeContent data={data} />)

    const h1 = screen.getAllByRole("heading", { level: 1 })
    expect(h1).toHaveLength(1)
    expect(h1[0]).toHaveTextContent(HOME_HEADING)
  })

  it("o título do destaque é um h2", () => {
    render(
      <HomeContent
        data={{ ...base, featured: { title: "Páscoa 2027", items: [card] } }}
      />
    )

    expect(
      screen.getByRole("heading", { level: 2, name: "Páscoa 2027" })
    ).toBeInTheDocument()
  })
})
