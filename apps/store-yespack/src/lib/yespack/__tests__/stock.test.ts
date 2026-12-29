import { describe, expect, it } from "vitest"

import { quantityInCart } from "../stock"

describe("quantityInCart", () => {
  it("soma as linhas da variante", () => {
    expect(
      quantityInCart(
        {
          items: [
            { variant_id: "a", quantity: 30 },
            { variant_id: "b", quantity: 5 },
            { variant_id: "a", quantity: 20 },
          ],
        },
        "a"
      )
    ).toBe(50)
  })

  it("sem carrinho, nada", () => {
    expect(quantityInCart(null, "a")).toBe(0)
  })
})
