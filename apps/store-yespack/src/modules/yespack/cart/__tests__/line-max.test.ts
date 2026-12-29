import { describe, expect, it } from "vitest"

import { lineMax } from "../line-max"

describe("lineMax", () => {
  it("a própria linha conta dentro do disponível", () => {
    expect(lineMax({ available: 32, otherLines: 0, min: 10, step: 5 })).toBe(30)
  })

  it("as outras linhas da mesma variante saem do disponível", () => {
    expect(lineMax({ available: 100, otherLines: 50, min: 10, step: 5 })).toBe(
      50
    )
  })

  it("sem sobra para o mínimo, o máximo é 0", () => {
    expect(lineMax({ available: 30, otherLines: 25, min: 10, step: 5 })).toBe(0)
  })

  it("sem controle de estoque, sem máximo", () => {
    expect(
      lineMax({ available: null, otherLines: 50, min: 10, step: 5 })
    ).toBeNull()
  })
})
