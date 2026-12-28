import { validateQuantity } from "../product-specs/validate-quantity"

const spec = { min_quantity: 10, step_quantity: 5 }
const minimum = {
  ok: false,
  message: "A quantidade mínima deste produto é 10 caixas.",
}
const multiple = {
  ok: false,
  message: "Este produto é vendido em múltiplos de 5 caixas.",
}

describe("validateQuantity", () => {
  it.each([
    [10, { ok: true }],
    [15, { ok: true }],
    [9, minimum],
    [12, multiple],
  ])("com mínimo 10 e passo 5, %p", (quantity, expected) => {
    expect(validateQuantity(quantity, spec)).toEqual(expected)
  })

  it("aceita 1 sem restrição", () => {
    expect(
      validateQuantity(1, { min_quantity: 1, step_quantity: 1 })
    ).toEqual({ ok: true })
  })
})
