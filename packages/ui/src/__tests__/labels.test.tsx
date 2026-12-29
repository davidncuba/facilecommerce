// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { Price } from "../components/price"
import { ProductCard } from "../components/product-card"
import { QuantitySelector } from "../components/quantity-selector"
import { WholesaleProgress } from "../components/wholesale-progress"
import { WholesaleTierTable } from "../components/wholesale-tier-table"
import type { WholesaleTier } from "../lib/wholesale"

const PORTUGUESE = /Atacado|Esgotado|Quantidade|caixa|Preço|quantidade|Falta|R\$/

afterEach(() => {
  expect(document.body.innerHTML).not.toMatch(PORTUGUESE)
  cleanup()
})

const gbp = { currencyCode: "gbp", locale: "en-GB" }
const text = (element: Element) => element.textContent!.replace(/\s/g, " ")

const tiers: WholesaleTier[] = [
  { minQuantity: 1, maxQuantity: 1, unitAmount: 6.99 },
  { minQuantity: 10, maxQuantity: 24, unitAmount: 5.99 },
  { minQuantity: 25, maxQuantity: null, unitAmount: 4.99 },
]

describe("componentes em en-GB", () => {
  it("Price", () => {
    const { container } = render(
      <Price amount={6.99} compareAtAmount={8.99} wholesaleAmount={4.99} {...gbp} />
    )

    expect(text(container)).toBe("Previous price: £8.99£6.99Bulk price: £4.99")
  })

  it.each([
    [undefined, "Bulk price: £4.99"],
    [1, "Bulk price from 1 item: £4.99"],
    [25, "Bulk price from 25 items: £4.99"],
  ])("ProductCard com atacado a partir de %s", (quantity, expected) => {
    const { container } = render(
      <ProductCard
        href="#"
        title="Name keyring"
        imageAlt=""
        price={6.99}
        wholesaleFromAmount={4.99}
        wholesaleFromQuantity={quantity}
        {...gbp}
      />
    )

    expect(text(container)).toContain(expected)
  })

  it("ProductCard sem estoque", () => {
    render(
      <ProductCard href="#" title="Name keyring" imageAlt="" price={6.99} soldOut {...gbp} />
    )

    expect(screen.getByText("Sold out")).toBeTruthy()
  })

  it("QuantitySelector lê o milhar com vírgula", () => {
    const onChange = vi.fn()
    render(
      <QuantitySelector value={1} min={1} step={1} onChange={onChange} locale="en-GB" />
    )
    const input = screen.getByRole("textbox", { name: "Quantity" })

    expect(screen.getByRole("button", { name: "Decrease quantity" })).toBeTruthy()
    expect(screen.getByRole("button", { name: "Increase quantity" })).toBeTruthy()

    fireEvent.change(input, { target: { value: "1,000" } })
    fireEvent.blur(input)
    expect(onChange).toHaveBeenCalledWith(1000)
  })

  it.each([
    [9, "Add 1 more item for the bulk price (£5.99 each)"],
    [5, "Add 5 more items for the bulk price (£5.99 each)"],
    [25, "You already have the best bulk price"],
  ])("WholesaleProgress com %i", (quantity, expected) => {
    const { container } = render(
      <WholesaleProgress tiers={tiers} quantity={quantity} {...gbp} />
    )

    expect(text(container)).toBe(expected)
  })

  it("WholesaleProgress com unidade própria", () => {
    const { container } = render(
      <WholesaleProgress
        tiers={tiers}
        quantity={9}
        unit="keyrings"
        unitSingular="keyring"
        {...gbp}
      />
    )

    expect(text(container)).toContain("Add 1 more keyring for")
  })

  it("WholesaleTierTable", () => {
    render(<WholesaleTierTable tiers={tiers} {...gbp} />)

    expect(screen.getByRole("table", { name: "Bulk prices by quantity" })).toBeTruthy()
    expect(
      screen.getAllByRole("columnheader").map((cell) => cell.textContent)
    ).toEqual(["Quantity", "Price each"])
    expect(screen.getByText("1")).toBeTruthy()
    expect(screen.getByText("10 to 24")).toBeTruthy()
    expect(screen.getByText("25 or more")).toBeTruthy()
  })
})
