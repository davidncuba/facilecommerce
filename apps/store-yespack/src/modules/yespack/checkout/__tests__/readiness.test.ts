import { describe, expect, it } from "vitest"

import { checkoutReadiness } from "../readiness"

const line = (
  id: string,
  quantity: number,
  variant: { inventory_quantity?: number | null; manage_inventory?: boolean } = {
    inventory_quantity: 100,
    manage_inventory: true,
  },
  variantId = `variant_${id}`
) => ({ id, variant_id: variantId, quantity, variant })

const REASON = "Ajuste as quantidades em vermelho antes de finalizar."

describe("checkoutReadiness", () => {
  it("linhas dentro do estoque: pronto", () => {
    expect(checkoutReadiness({ items: [line("a", 50)] })).toEqual({
      ready: true,
    })
  })

  it("recusa linha acima do estoque", () => {
    expect(
      checkoutReadiness({
        items: [line("a", 50), line("b", 120)],
      })
    ).toEqual({ ready: false, reason: REASON })
  })

  it("soma as linhas da mesma variante, como no carrinho", () => {
    expect(
      checkoutReadiness({
        items: [
          line("a", 60, undefined, "variant_x"),
          line("b", 60, undefined, "variant_x"),
        ],
      })
    ).toEqual({ ready: false, reason: REASON })
  })

  it("o estoque fresco vale mais que o do carrinho", () => {
    const cart = { items: [line("a", 50)] }

    expect(
      checkoutReadiness(cart, { stock: new Map([["variant_a", 40]]) })
    ).toEqual({ ready: false, reason: REASON })
  })

  it("usa o mínimo e o passo da ficha técnica", () => {
    // 100 disponíveis com mínimo 30 e passo 25: o máximo vendável é 80.
    const cart = { items: [line("a", 90)] }
    const specs = new Map([["variant_a", { minQuantity: 30, stepQuantity: 25 }]])

    expect(checkoutReadiness(cart, { specs })).toEqual({
      ready: false,
      reason: REASON,
    })
    expect(checkoutReadiness({ items: [line("a", 80)] }, { specs })).toEqual({
      ready: true,
    })
  })

  it("sem controle de estoque, sem teto", () => {
    expect(
      checkoutReadiness({
        items: [line("a", 5000, { manage_inventory: false })],
      })
    ).toEqual({ ready: true })
  })

  it("carrinho vazio não está pronto", () => {
    expect(checkoutReadiness({ items: [] })).toEqual({
      ready: false,
      reason: "Seu carrinho está vazio.",
    })
    expect(checkoutReadiness(null).ready).toBe(false)
  })
})
