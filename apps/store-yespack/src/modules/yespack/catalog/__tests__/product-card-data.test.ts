import type { WholesaleTier } from "@facilecommerce/ui/lib/wholesale"
import type { VariantSpecView } from "@lib/yespack/specs"
import { HttpTypes } from "@medusajs/types"
import { describe, expect, it } from "vitest"

import { toCardData } from "../product-card-data"

type VariantInput = {
  id: string
  amount: number | null
  inventory?: number | null
  manageInventory?: boolean
  allowBackorder?: boolean
}

const variant = ({
  id,
  amount,
  inventory = 1000,
  manageInventory = true,
  allowBackorder = false,
}: VariantInput) =>
  ({
    id,
    manage_inventory: manageInventory,
    allow_backorder: allowBackorder,
    inventory_quantity: inventory,
    calculated_price:
      amount === null
        ? null
        : { calculated_amount: amount, currency_code: "brl" },
  } as unknown as HttpTypes.StoreProductVariant)

const product = (variants: HttpTypes.StoreProductVariant[]) =>
  ({
    id: "prod_1",
    handle: "caixa-brigadeiro",
    title: "Caixa para brigadeiro",
    thumbnail: "http://localhost:9000/static/caixa.jpg",
    variants,
  } as unknown as HttpTypes.StoreProduct)

const spec = (overrides: Partial<VariantSpecView> = {}): VariantSpecView => ({
  minQuantity: 1,
  stepQuantity: 1,
  productionDays: null,
  material: null,
  color: null,
  windowType: null,
  grammageGsm: null,
  assembled: null,
  shipping: null,
  ...overrides,
})

const tier = (minQuantity: number, unitAmount: number): WholesaleTier => ({
  minQuantity,
  maxQuantity: null,
  unitAmount,
})

describe("toCardData", () => {
  it("monta link, título e imagem do produto", () => {
    const data = toCardData(
      product([variant({ id: "v1", amount: 2.5 })]),
      new Map()
    )

    expect(data).toMatchObject({
      href: "/produto/caixa-brigadeiro",
      title: "Caixa para brigadeiro",
      imageUrl: "http://localhost:9000/static/caixa.jpg",
      imageAlt: "Caixa para brigadeiro",
      soldOut: false,
    })
  })

  it("usa o menor preço base entre as variantes", () => {
    const data = toCardData(
      product([
        variant({ id: "v1", amount: 3.1 }),
        variant({ id: "v2", amount: 2.5 }),
        variant({ id: "v3", amount: null }),
      ]),
      new Map()
    )

    expect(data?.price).toBe(2.5)
  })

  it("devolve null quando nenhuma variante tem preço", () => {
    expect(
      toCardData(product([variant({ id: "v1", amount: null })]), new Map())
    ).toBeNull()
  })

  it("marca esgotado quando todas as variantes têm disponível abaixo do mínimo", () => {
    const specs = new Map([
      ["v1", spec({ minQuantity: 50, stepQuantity: 10 })],
      ["v2", spec({ minQuantity: 50, stepQuantity: 10 })],
    ])

    const data = toCardData(
      product([
        variant({ id: "v1", amount: 2.5, inventory: 49 }),
        variant({ id: "v2", amount: 2.7, inventory: 0 }),
      ]),
      new Map(),
      specs
    )

    expect(data?.soldOut).toBe(true)
  })

  it("não marca esgotado quando uma variante ainda pode ser vendida", () => {
    const specs = new Map([["v1", spec({ minQuantity: 50 })]])

    const data = toCardData(
      product([
        variant({ id: "v1", amount: 2.5, inventory: 10 }),
        variant({
          id: "v2",
          amount: 2.7,
          inventory: 0,
          manageInventory: false,
        }),
      ]),
      new Map(),
      specs
    )

    expect(data?.soldOut).toBe(false)
  })

  it("usa a primeira faixa da variante de menor preço no selo", () => {
    const tiers = new Map([
      ["v1", [tier(100, 2.9)]],
      ["v2", [tier(50, 2.25), tier(200, 2.05)]],
    ])

    const data = toCardData(
      product([
        variant({ id: "v1", amount: 3.1 }),
        variant({ id: "v2", amount: 2.5 }),
      ]),
      tiers
    )

    expect(data).toMatchObject({
      wholesaleFromQuantity: 50,
      wholesaleFromAmount: 2.25,
    })
  })

  it("sem faixas, não há selo", () => {
    const data = toCardData(
      product([variant({ id: "v1", amount: 2.5 })]),
      new Map()
    )

    expect(data?.wholesaleFromQuantity).toBeUndefined()
    expect(data?.wholesaleFromAmount).toBeUndefined()
  })

  it("mostra a medida da caixa montada", () => {
    const specs = new Map([
      [
        "v1",
        spec({
          assembled: { length: 15, width: 12, height: 4 },
          shipping: { length: 30, width: 20, height: 2 },
        }),
      ],
    ])

    const data = toCardData(
      product([variant({ id: "v1", amount: 2.5 })]),
      new Map(),
      specs
    )

    expect(data?.subtitle).toBe("15×12×4 cm")
  })

  it("sem a medida montada, mostra a de expedição", () => {
    const specs = new Map([
      ["v1", spec({ shipping: { length: 30, width: 20, height: 2 } })],
    ])

    const data = toCardData(
      product([variant({ id: "v1", amount: 2.5 })]),
      new Map(),
      specs
    )

    expect(data?.subtitle).toBe("30×20×2 cm")
  })

  it("sem especificações, não há subtítulo", () => {
    const data = toCardData(
      product([variant({ id: "v1", amount: 2.5 })]),
      new Map()
    )

    expect(data?.subtitle).toBeUndefined()
  })
})
