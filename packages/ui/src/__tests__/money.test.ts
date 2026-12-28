import { describe, expect, it } from "vitest"
import { formatMoney } from "../lib/money"

const format = (amount: number) =>
  formatMoney(amount, "brl", "pt-BR").replace(/\s/g, " ")

describe("formatMoney", () => {
  it.each([
    [2.5, "R$ 2,50"],
    [2.105, "R$ 2,11"],
    [0, "R$ 0,00"],
  ])("%d vira %s", (amount, expected) => {
    expect(format(amount)).toBe(expected)
  })
})
