import { describe, expect, it } from "vitest"

import {
  cartErrorMessage,
  droppedCoupons,
  hasWholesale,
} from "../cart-messages"

const GENERIC = "Não foi possível atualizar o carrinho. Tente de novo."
const MIN = "A quantidade mínima deste produto é 10 caixas."
const STEP = "Este produto é vendido em múltiplos de 5 caixas."
const NO_STOCK = "Não há caixas suficientes em estoque."

describe("droppedCoupons", () => {
  it("devolve o código que não entrou no carrinho", () => {
    expect(droppedCoupons(["VERAO10"], { promotions: [] })).toEqual([
      "VERAO10",
    ])
    expect(droppedCoupons(["VERAO10"], {})).toEqual(["VERAO10"])
  })

  it("não diferencia maiúsculas", () => {
    expect(
      droppedCoupons(["verao10"], { promotions: [{ code: "VERAO10" }] })
    ).toEqual([])
  })
})

describe("cartErrorMessage", () => {
  it.each([MIN, STEP])("passa igual: %s", (message) => {
    expect(cartErrorMessage(new Error(message))).toBe(message)
  })

  it("tira o ponto duplicado que o medusaError do starter acrescenta", () => {
    expect(cartErrorMessage(new Error(`${MIN}.`))).toBe(MIN)
  })

  it("passa outra mensagem em pt-BR do backend", () => {
    const message = "Variante variant_1 não encontrada."
    expect(cartErrorMessage(new Error(message))).toBe(message)
  })

  it("traduz a recusa de estoque do Medusa", () => {
    expect(
      cartErrorMessage(
        new Error("Variant x does not have the required inventory")
      )
    ).toBe(NO_STOCK)
    expect(cartErrorMessage(new Error("Not enough stock. Available: 40"))).toBe(
      `${NO_STOCK} Disponível: 40.`
    )
  })

  it.each([
    new Error("Something exploded"),
    new Error("Variant Caixa Média does not have a price."),
    new Error("No response received: [object Object]"),
    undefined,
    {},
  ])("usa a mensagem genérica para %s", (error) => {
    expect(cartErrorMessage(error)).toBe(GENERIC)
  })

  it.each(["CPF inválido. Confira o número.", "Informe um telefone com DDD."])(
    "tira o prefixo do medusaError da recusa em pt-BR: %s",
    (message) => {
      expect(
        cartErrorMessage(
          new Error(`Error setting up the request: ${message}.`)
        )
      ).toBe(message)
    }
  )

  it("sem texto aproveitável, usa a mensagem pedida", () => {
    expect(cartErrorMessage(new Error("Something exploded"), "Outra.")).toBe(
      "Outra."
    )
  })
})

describe("hasWholesale", () => {
  it("lê a faixa gravada na linha", () => {
    expect(
      hasWholesale({ metadata: { wholesale_tier_min_quantity: 50 } })
    ).toBe(50)
  })

  it("é null sem faixa", () => {
    expect(hasWholesale({})).toBeNull()
    expect(hasWholesale({ metadata: null })).toBeNull()
    expect(
      hasWholesale({ metadata: { wholesale_tier_min_quantity: null } })
    ).toBeNull()
  })
})
