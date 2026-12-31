import { FreeShippingRule, isFreeShippingActive } from "../free-shipping"
import { BR_REGIONS, BR_STATES } from "../regions-br"

const rule = (change: Partial<FreeShippingRule> = {}): FreeShippingRule => ({
  enabled: true,
  min_subtotal: null,
  starts_on: null,
  ends_on: null,
  states: [],
  ...change,
})

const active = (
  change: Partial<FreeShippingRule>,
  input: { subtotal?: number; state?: string | null; now?: string } = {}
) =>
  isFreeShippingActive(rule(change), {
    subtotal: input.subtotal ?? 100,
    state: input.state === undefined ? "SP" : input.state,
    now: new Date(input.now ?? "2026-12-15T12:00:00-03:00"),
  })

describe("isFreeShippingActive", () => {
  it("é falso sem regra ou com a regra desligada", () => {
    expect(
      isFreeShippingActive(null, { subtotal: 100, state: "SP", now: new Date() })
    ).toBe(false)
    expect(active({ enabled: false })).toBe(false)
  })

  it("ligada sem filtros vale para qualquer carrinho, mesmo sem UF", () => {
    expect(active({})).toBe(true)
    expect(active({}, { subtotal: 0, state: null })).toBe(true)
  })

  it("exige o subtotal mínimo, inclusive", () => {
    expect(active({ min_subtotal: 300 }, { subtotal: 299.99 })).toBe(false)
    expect(active({ min_subtotal: 300 }, { subtotal: 300 })).toBe(true)
    // Ruído de ponto flutuante não tira o frete de quem atingiu o mínimo.
    // 0.7 + 0.1 é 0.7999999999999999.
    expect(active({ min_subtotal: 0.8 }, { subtotal: 0.7 + 0.1 })).toBe(true)
  })

  it.each([
    ["2026-12-09T23:59:00-03:00", false],
    ["2026-12-10T00:00:00-03:00", true],
    // 02:30 UTC do dia 10 ainda é dia 9 em São Paulo.
    ["2026-12-10T02:30:00Z", false],
    ["2026-12-20T23:30:00-03:00", true],
    ["2026-12-21T02:30:00Z", true],
    ["2026-12-21T00:00:00-03:00", false],
  ])("período inclusivo em São Paulo: %s -> %s", (now, expected) => {
    expect(
      active({ starts_on: "2026-12-10", ends_on: "2026-12-20" }, { now })
    ).toBe(expected)
  })

  it("vale só para os estados marcados", () => {
    const states = ["SP", "RJ", "MG", "ES"]
    expect(active({ states }, { state: "MG" })).toBe(true)
    expect(active({ states }, { state: "PE" })).toBe(false)
    expect(active({ states }, { state: null })).toBe(false)
  })
})

describe("regiões", () => {
  it("cobrem as 27 UFs sem repetir", () => {
    expect(BR_REGIONS.Sudeste).toEqual(["SP", "RJ", "MG", "ES"])
    expect(BR_STATES).toHaveLength(27)
    expect(new Set(BR_STATES).size).toBe(27)
  })
})
