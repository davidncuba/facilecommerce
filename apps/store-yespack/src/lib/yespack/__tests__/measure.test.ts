import { describe, expect, it } from "vitest"

import { formatMeasure, measureLabel } from "../measure"
import type { VariantSpecView } from "../specs"

const spec: VariantSpecView = {
  minQuantity: 1,
  stepQuantity: 1,
  productionDays: null,
  material: null,
  color: null,
  windowType: null,
  grammageGsm: null,
  assembled: null,
  shipping: null,
}

describe("formatMeasure", () => {
  it("usa vírgula decimal", () => {
    expect(formatMeasure({ length: 15, width: 12, height: 4 })).toBe(
      "15×12×4 cm"
    )
    expect(formatMeasure({ length: 15.5, width: 12, height: 4 })).toBe(
      "15,5×12×4 cm"
    )
    expect(formatMeasure(null)).toBeNull()
  })
})

describe("measureLabel", () => {
  const assembled = { length: 15, width: 12, height: 4 }
  const shipping = { length: 30, width: 20, height: 2 }

  it("prefere as medidas montadas", () => {
    expect(measureLabel({ ...spec, assembled, shipping })).toBe("15×12×4 cm")
  })

  it("sem montada usa a de expedição", () => {
    expect(measureLabel({ ...spec, shipping })).toBe("30×20×2 cm")
    expect(measureLabel(spec)).toBeNull()
  })
})
