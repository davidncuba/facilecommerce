import { computeTierPrices, round2 } from "../wholesale/compute"
import { tiersInputSchema } from "../../modules/wholesale/validation"

const tiers = [
  { min_quantity: 50, max_quantity: 199, discount_percent: 10 },
  { min_quantity: 200, max_quantity: null, discount_percent: 18 },
]

describe("round2", () => {
  it("arredonda para centavos sem erro de ponto flutuante", () => {
    expect(round2(2.5 * 0.9)).toBe(2.25)
    expect(round2(2.5 * 0.82)).toBe(2.05)
    expect(round2(3 * 0.9)).toBe(2.7)
    expect(round2(1.005)).toBe(1.01)
    expect(round2(2.675)).toBe(2.68)
  })
})

describe("computeTierPrices", () => {
  it("sem sobrescrita aplica o desconto de cada faixa", () => {
    expect(computeTierPrices(2.5, tiers, [])).toEqual({
      prices: [
        { min_quantity: 50, max_quantity: 199, amount: 2.25 },
        { min_quantity: 200, max_quantity: null, amount: 2.05 },
      ],
      orphaned: [],
    })
  })

  it("a sobrescrita substitui o preço da faixa", () => {
    const { prices } = computeTierPrices(2.5, tiers, [
      { tier_min_quantity: 200, unit_amount: 1.9 },
    ])
    expect(prices).toEqual([
      { min_quantity: 50, max_quantity: 199, amount: 2.25 },
      { min_quantity: 200, max_quantity: null, amount: 1.9 },
    ])
  })

  it("sobrescrita de faixa inexistente fica órfã e é ignorada", () => {
    const result = computeTierPrices(2.5, tiers, [
      { tier_min_quantity: 500, unit_amount: 1.5 },
    ])
    expect(result.orphaned).toEqual([500])
    expect(result.prices.map((p) => p.amount)).toEqual([2.25, 2.05])
  })

  it("faixa com preço maior ou igual à base não é gravada", () => {
    const { prices } = computeTierPrices(2.5, tiers, [
      { tier_min_quantity: 50, unit_amount: 2.6 },
    ])
    expect(prices).toEqual([{ min_quantity: 200, max_quantity: null, amount: 2.05 }])
    expect(
      computeTierPrices(2.5, tiers, [{ tier_min_quantity: 50, unit_amount: 2.5 }]).prices
    ).toHaveLength(1)
  })

  it("ordena as faixas pelo mínimo", () => {
    const { prices } = computeTierPrices(2.5, [...tiers].reverse(), [])
    expect(prices.map((p) => p.min_quantity)).toEqual([50, 200])
  })
})

describe("tiersInputSchema", () => {
  const parse = (input: unknown) => tiersInputSchema.safeParse(input)
  const tier = (min: number, max: number | null, discount = 10) => ({
    min_quantity: min,
    max_quantity: max,
    discount_percent: discount,
  })

  it("aceita faixas contíguas e devolve ordenadas", () => {
    const result = parse([tier(200, null, 18), tier(50, 199, 10)])
    expect(result.success).toBe(true)
    expect(result.data).toEqual(tiers)
  })

  it("aceita lista vazia", () => {
    expect(parse([]).success).toBe(true)
  })

  it("recusa sobreposição", () => {
    expect(parse([tier(50, 199), tier(150, null)]).success).toBe(false)
  })

  it("recusa buraco", () => {
    expect(parse([tier(50, 99), tier(200, null)]).success).toBe(false)
  })

  it("recusa faixa aberta que não seja a última", () => {
    expect(parse([tier(50, null), tier(200, null)]).success).toBe(false)
    expect(parse([tier(50, null), tier(200, 299)]).success).toBe(false)
  })

  it("recusa min_quantity 1", () => {
    expect(parse([tier(1, 49), tier(50, null)]).success).toBe(false)
  })

  it("recusa desconto 0 ou 100", () => {
    expect(parse([tier(50, null, 0)]).success).toBe(false)
    expect(parse([tier(50, null, 100)]).success).toBe(false)
  })

  it("recusa máximo menor que o mínimo e números não inteiros", () => {
    expect(parse([tier(50, 40)]).success).toBe(false)
    expect(parse([tier(50.5, null)]).success).toBe(false)
  })
})
