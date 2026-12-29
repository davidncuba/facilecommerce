import { describe, expect, it } from "vitest"
import {
  getActiveTier,
  getNextTier,
  normalizeQuantity,
  parseQuantity,
  type WholesaleTier,
} from "../lib/wholesale"

const tiers: WholesaleTier[] = [
  { minQuantity: 50, maxQuantity: 99, unitAmount: 2.1 },
  { minQuantity: 1, maxQuantity: 49, unitAmount: 2.5 },
  { minQuantity: 100, maxQuantity: null, unitAmount: 1.9 },
]

describe("normalizeQuantity", () => {
  it.each([
    ["", 10],
    [0, 10],
    [-3, 10],
    ["abc", 10],
    [7, 10],
    [12, 15],
    [15, 15],
    [12.4, 15],
    ["20", 20],
    // entradas fora do comum
    ["12,4", 15],
    // separador de milhar do pt-BR
    ["1.000", 1000],
    ["1.500", 1500],
    [" 12.000 ", 12000],
    ["1.000,4", 1005],
    [null, 10],
    [undefined, 10],
    [NaN, 10],
    [Infinity, 10],
    ["1e400", 10],
    [true, 10],
  ])("min 10 passo 5: %j vira %i", (raw, expected) => {
    expect(normalizeQuantity(raw, { min: 10, step: 5 })).toBe(expected)
  })

  it("min 1 passo 1 mantem o valor", () => {
    expect(normalizeQuantity(3, { min: 1, step: 1 })).toBe(3)
  })

  it("minimo fora do multiplo sobe para o proximo multiplo", () => {
    expect(normalizeQuantity("", { min: 12, step: 5 })).toBe(15)
  })

  it("passo ou minimo invalidos caem para 1", () => {
    expect(normalizeQuantity(3, { min: 0, step: 0 })).toBe(3)
    expect(normalizeQuantity("", { min: NaN, step: -5 })).toBe(1)
  })
})

describe("quantidade por idioma", () => {
  it.each([
    ["1,000", "en-GB", 1000],
    ["12,000.5", "en-GB", 12000.5],
    ["2.5", "en-GB", 2.5],
    ["1.000", "pt-BR", 1000],
    ["1.000", undefined, 1000],
  ])("%s em %s vale %d", (raw, locale, expected) => {
    expect(parseQuantity(raw, locale)).toBe(expected)
  })

  it("vírgula fora do lugar em inglês não é decimal", () => {
    expect(parseQuantity("12,4", "en-GB")).toBeNaN()
  })

  it("normalizeQuantity repassa o idioma", () => {
    expect(
      normalizeQuantity("1,000", { min: 1, step: 1, locale: "en-GB" })
    ).toBe(1000)
  })
})

describe("getActiveTier", () => {
  it.each([
    [1, 2.5],
    [49, 2.5],
    [50, 2.1],
    [99, 2.1],
    [100, 1.9],
    [5000, 1.9],
  ])("qtd %i paga %d", (quantity, unitAmount) => {
    expect(getActiveTier(tiers, quantity)?.unitAmount).toBe(unitAmount)
  })

  it("sem faixas retorna null", () => {
    expect(getActiveTier([], 10)).toBeNull()
  })

  it("acima de uma ultima faixa fechada retorna null", () => {
    expect(
      getActiveTier([{ minQuantity: 1, maxQuantity: 9, unitAmount: 2 }], 10)
    ).toBeNull()
  })

  it("nao reordena o array recebido", () => {
    getActiveTier(tiers, 10)

    expect(tiers.map((tier) => tier.minQuantity)).toEqual([50, 1, 100])
  })
})

describe("getNextTier", () => {
  it("diz quanto falta para a proxima faixa", () => {
    expect(getNextTier(tiers, 30)).toEqual({ tier: tiers[0], missing: 20 })
  })

  it("no limite ja aponta a faixa seguinte", () => {
    expect(getNextTier(tiers, 50)).toEqual({ tier: tiers[2], missing: 50 })
  })

  it("na ultima faixa retorna null", () => {
    expect(getNextTier(tiers, 100)).toBeNull()
  })
})
