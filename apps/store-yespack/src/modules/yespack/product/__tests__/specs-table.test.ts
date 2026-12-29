import { describe, expect, it } from "vitest"

import { specRows } from "../specs-table"

const spec = {
  minQuantity: 10,
  stepQuantity: 5,
  productionDays: 7,
  material: "Papel cartão",
  color: null,
  windowType: "Com visor",
  grammageGsm: 300,
  assembled: { length: 15, width: 12, height: 4 },
  shipping: null,
}

describe("specRows", () => {
  it("mostra só as linhas com valor, na ordem e com as unidades", () => {
    expect(specRows(spec)).toEqual([
      ["Medidas da caixa montada", "15×12×4 cm"],
      ["Material", "Papel cartão"],
      ["Gramatura", "300 g/m²"],
      ["Visor", "Com visor"],
      ["Prazo de produção", "7 dias úteis"],
      ["Pedido mínimo", "10 caixas"],
      ["Vendido em múltiplos de", "5 caixas"],
    ])
  })
})
