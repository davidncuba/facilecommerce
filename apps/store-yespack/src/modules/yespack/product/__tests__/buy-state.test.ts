import { describe, expect, it } from "vitest"

import { buyState, withBaseTier } from "../buy-state"

const spec = { minQuantity: 10, stepQuantity: 5 }
const tiers = [
  { minQuantity: 50, maxQuantity: 199, unitAmount: 2.25 },
  { minQuantity: 200, maxQuantity: null, unitAmount: 2.05 },
]

describe("buyState", () => {
  it("disponível 12, mínimo 10 e passo 5: máximo 10, à venda", () => {
    const state = buyState({ price: 2.5, available: 12 }, spec, tiers, 10)

    expect(state.min).toBe(10)
    expect(state.step).toBe(5)
    expect(state.max).toBe(10)
    expect(state.soldOut).toBe(false)
  })

  it("disponível 7, abaixo do mínimo: esgotado", () => {
    expect(
      buyState({ price: 2.5, available: 7 }, spec, tiers, 10).soldOut
    ).toBe(true)
  })

  it("sem controle de estoque: sem teto", () => {
    const state = buyState({ price: 2.5, available: null }, spec, tiers, 10)

    expect(state.max).toBeNull()
    expect(state.soldOut).toBe(false)
  })

  it("50 caixas na faixa 50–199 de 2,25: unitário 2,25 e total 112,50", () => {
    const state = buyState({ price: 2.5, available: null }, spec, tiers, 50)

    expect(state.activeTier).toEqual(tiers[0])
    expect(state.unitEstimate).toBe(2.25)
    expect(state.totalEstimate).toBe(112.5)
  })

  it("abaixo da primeira faixa: preço base", () => {
    const state = buyState({ price: 2.5, available: null }, spec, tiers, 20)

    expect(state.activeTier).toBeNull()
    expect(state.unitEstimate).toBe(2.5)
    expect(state.totalEstimate).toBe(50)
  })

  it("sem especificação: mínimo e passo 1", () => {
    const state = buyState({ price: 2.5, available: 3 }, null, [], 1)

    expect(state).toMatchObject({ min: 1, step: 1, max: 3, soldOut: false })
  })
})

describe("buyState com o que já está no carrinho", () => {
  it("disponível 32 com 30 no carrinho: não dá para comprar mais, por causa do carrinho", () => {
    const state = buyState(
      { price: 2.5, available: 32, inCart: 30 },
      spec,
      tiers,
      10
    )

    expect(state.max).toBe(0)
    expect(state.soldOut).toBe(true)
    expect(state.heldInCart).toBe(true)
  })

  it("disponível 100 com 50 no carrinho: máximo 50", () => {
    const state = buyState(
      { price: 2.5, available: 100, inCart: 50 },
      spec,
      tiers,
      10
    )

    expect(state.max).toBe(50)
    expect(state.soldOut).toBe(false)
    expect(state.heldInCart).toBe(false)
  })

  it("esgotado de verdade não é culpa do carrinho", () => {
    const state = buyState(
      { price: 2.5, available: 7, inCart: 5 },
      spec,
      tiers,
      10
    )

    expect(state.soldOut).toBe(true)
    expect(state.heldInCart).toBe(false)
  })

  it("sem limite de estoque, o carrinho não conta", () => {
    const state = buyState(
      { price: 2.5, available: null, inCart: 500 },
      spec,
      tiers,
      10
    )

    expect(state.max).toBeNull()
    expect(state.soldOut).toBe(false)
  })
})

describe("withBaseTier", () => {
  it("põe a faixa base antes das de atacado", () => {
    expect(withBaseTier(tiers, 2.5)).toEqual([
      { minQuantity: 1, maxQuantity: 49, unitAmount: 2.5 },
      ...tiers,
    ])
  })

  it("sem faixas de atacado, não há faixa nenhuma", () => {
    expect(withBaseTier([], 2.5)).toEqual([])
  })
})
