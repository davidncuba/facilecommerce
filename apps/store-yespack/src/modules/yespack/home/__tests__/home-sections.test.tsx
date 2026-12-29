import { render, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { DIFERENCIAIS } from "../../../../content/diferenciais"
import type { ProductCardData } from "../../catalog/product-card-data"
import HomeCategories from "../categories"
import Diferenciais from "../diferenciais"
import FeaturedSection from "../featured"
import WholesaleBlock from "../wholesale-block"

const card: ProductCardData = {
  href: "/produto/caixa-brigadeiro",
  title: "Caixa para brigadeiro",
  imageUrl: null,
  imageAlt: "Caixa para brigadeiro",
  subtitle: "15×12×4 cm",
  price: 2.5,
  soldOut: false,
}

const tiers = [
  { minQuantity: 50, maxQuantity: 199, discountPercent: 10 },
  { minQuantity: 200, maxQuantity: null, discountPercent: 18 },
]

// Intl usa espaço não separável entre "R$" e o valor.
const money = (text: string) =>
  new RegExp(text.replace("$", "\\$").replaceAll(" ", "\\s"))

describe("FeaturedSection", () => {
  it("sem produtos, não mostra nada", () => {
    const { container } = render(
      <FeaturedSection title="Páscoa 2027" items={[]} />
    )

    expect(container).toBeEmptyDOMElement()
  })

  it("mostra o título da coleção e os cards", () => {
    render(<FeaturedSection title="Páscoa 2027" items={[card]} />)

    expect(
      screen.getByRole("heading", { name: "Páscoa 2027" })
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: /Caixa para brigadeiro/ })
    ).toHaveAttribute("href", "/produto/caixa-brigadeiro")
  })
})

describe("WholesaleBlock", () => {
  it("sem faixas, não mostra o bloco", () => {
    const { container } = render(<WholesaleBlock tiers={[]} example={null} />)

    expect(container).toBeEmptyDOMElement()
  })

  it("mostra a primeira faixa, os percentuais e o aviso", () => {
    render(<WholesaleBlock tiers={tiers} example={null} />)

    expect(
      screen.getByText(/a partir de 50 caixas você paga menos/)
    ).toBeInTheDocument()
    expect(screen.getByText(/10%/)).toBeInTheDocument()
    expect(screen.getByText(/18%/)).toBeInTheDocument()
    expect(screen.getByText(/pode variar por produto/)).toBeInTheDocument()
    expect(screen.getByRole("link", { name: /atacado/i })).toHaveAttribute(
      "href",
      "/atacado"
    )
  })

  it("mostra a economia do exemplo", () => {
    render(
      <WholesaleBlock
        tiers={tiers}
        example={{ quantity: 50, baseAmount: 2.5, tierAmount: 2.25 }}
      />
    )

    const example = screen.getByTestId("wholesale-example")
    expect(example).toHaveTextContent(money("R$ 125,00"))
    expect(example).toHaveTextContent(money("R$ 112,50"))
    expect(example).toHaveTextContent(money("economia de R$ 12,50"))
  })

  it("sem economia no exemplo, não mostra o exemplo", () => {
    render(
      <WholesaleBlock
        tiers={tiers}
        example={{ quantity: 50, baseAmount: 2.5, tierAmount: 2.5 }}
      />
    )

    expect(screen.queryByTestId("wholesale-example")).not.toBeInTheDocument()
  })
})

describe("HomeCategories", () => {
  const category = (handle: string, name: string) => ({ handle, name })

  it("põe docinhos e ovo de colher em destaque, depois caixas para presente e as demais", () => {
    render(
      <HomeCategories
        categories={[
          category("com-visor", "Com visor"),
          category("caixas-para-presente", "Caixas para presente"),
          category("ovo-de-colher", "Ovo de colher"),
          category("brownies-e-bombons", "Brownies e bombons"),
          category("docinhos", "Docinhos"),
        ]}
      />
    )

    const links = screen
      .getAllByRole("link")
      .map((link) => link.getAttribute("href"))

    expect(links).toEqual([
      "/categoria/docinhos",
      "/categoria/ovo-de-colher",
      "/categoria/caixas-para-presente",
      "/categoria/com-visor",
      "/categoria/brownies-e-bombons",
    ])
    expect(
      within(screen.getByTestId("categories-featured")).getAllByRole("link")
    ).toHaveLength(2)
  })

  it("só mostra as categorias que existem", () => {
    render(<HomeCategories categories={[category("com-visor", "Com visor")]} />)

    expect(screen.getAllByRole("link")).toHaveLength(1)
    expect(screen.queryByTestId("categories-featured")).not.toBeInTheDocument()
  })

  it("sem categorias, não mostra nada", () => {
    const { container } = render(<HomeCategories categories={[]} />)

    expect(container).toBeEmptyDOMElement()
  })
})

describe("Diferenciais", () => {
  it("mostra cada diferencial marcado como fictício", () => {
    render(<Diferenciais />)

    const items = screen.getAllByRole("listitem")
    expect(items).toHaveLength(DIFERENCIAIS.length)
    items.forEach((item) => expect(item).toHaveTextContent("[FICTÍCIO]"))
  })
})
