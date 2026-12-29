import { STORE_LOCALE } from "./region-constants"
import type { Dims, VariantSpecView } from "./specs"

const format = new Intl.NumberFormat(STORE_LOCALE, {
  maximumFractionDigits: 2,
  useGrouping: false,
})

/** `"15,5×12×4 cm"`, ou `null` sem medidas. */
export function formatMeasure(dims: Dims | null): string | null {
  if (!dims) {
    return null
  }

  const sides = [dims.length, dims.width, dims.height]

  return `${sides.map((side) => format.format(side)).join("×")} cm`
}

/** Medida da caixa montada; sem ela, a de expedição. */
export function measureLabel(spec: VariantSpecView): string | null {
  return formatMeasure(spec.assembled ?? spec.shipping)
}
