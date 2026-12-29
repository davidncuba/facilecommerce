import { describe, expect, it } from "vitest"

import { clampQuantity, isSoldOut, sellableMax } from "../quantity"

describe("sellableMax", () => {
  it.each([
    [12, 10],
    [7, 0],
    [100, 100],
    [99, 95],
    [null, null],
    [10, 10],
    [0, 0],
    [-3, 0],
  ])("disponível %s com mínimo 10 e passo 5 dá %s", (available, max) => {
    expect(sellableMax(available, 10, 5)).toBe(max)
  })
})

describe("isSoldOut", () => {
  it("é true só quando não cabe o mínimo", () => {
    expect(isSoldOut(7, 10, 5)).toBe(true)
    expect(isSoldOut(10, 10, 5)).toBe(false)
    expect(isSoldOut(null, 10, 5)).toBe(false)
  })
})

describe("clampQuantity", () => {
  const opts = { min: 10, step: 5, max: null }

  it("aceita o milhar em pt-BR sem ajustar", () => {
    expect(clampQuantity("1.000", opts)).toEqual({
      value: 1000,
      adjusted: false,
      reason: null,
    })
  })

  it("sobe para o mínimo", () => {
    expect(clampQuantity(3, opts)).toEqual({
      value: 10,
      adjusted: true,
      reason: "min",
    })
  })

  it("sobe para o múltiplo", () => {
    expect(clampQuantity(12, opts)).toEqual({
      value: 15,
      adjusted: true,
      reason: "step",
    })
  })

  it("respeita o teto do estoque", () => {
    expect(clampQuantity(200, { ...opts, max: 95 })).toEqual({
      value: 95,
      adjusted: true,
      reason: "max",
    })
  })

  it("entrada vazia ou inválida vira o mínimo, com aviso", () => {
    for (const raw of ["", "abc", undefined]) {
      expect(clampQuantity(raw, opts)).toEqual({
        value: 10,
        adjusted: true,
        reason: "min",
      })
    }
  })

  it("avisa quando arredonda uma fração", () => {
    expect(clampQuantity("14,5", opts)).toEqual({
      value: 15,
      adjusted: true,
      reason: "step",
    })
  })
})
