export type AttrRef = { id: string; label: string; slug: string }

const ATTRIBUTE_FIELDS = ["material", "color", "window_type"] as const

const NUMBER_FIELDS = [
  "grammage_gsm",
  "assembled_length_cm",
  "assembled_width_cm",
  "assembled_height_cm",
  "min_quantity",
  "step_quantity",
  "production_days",
] as const

export type SpecFields = Partial<
  Record<(typeof ATTRIBUTE_FIELDS)[number], AttrRef | null> &
    Record<(typeof NUMBER_FIELDS)[number], number | null>
>

export type ResolvedSpec = {
  material: AttrRef | null
  color: AttrRef | null
  window_type: AttrRef | null
  grammage_gsm: number | null
  assembled_length_cm: number | null
  assembled_width_cm: number | null
  assembled_height_cm: number | null
  min_quantity: number
  step_quantity: number
  production_days: number | null
  /** true quando a variante não define o campo (vale o produto ou o padrão). */
  inherited: Record<keyof SpecFields, boolean>
}

/** Reduz um registro lido do banco aos campos da especificação. */
export function toSpecFields(
  record: object | null | undefined
): Required<SpecFields> | null {
  if (!record) {
    return null
  }
  const source = record as SpecFields
  const fields: Record<string, AttrRef | number | null> = {}
  for (const key of ATTRIBUTE_FIELDS) {
    const value = source[key]
    fields[key] = value
      ? { id: value.id, label: value.label, slug: value.slug }
      : null
  }
  for (const key of NUMBER_FIELDS) {
    fields[key] = source[key] ?? null
  }
  return fields as Required<SpecFields>
}

export function resolveVariantSpec(
  productSpec: SpecFields | null,
  variantSpec: SpecFields | null
): ResolvedSpec {
  const values: Record<string, AttrRef | number | null> = {}
  const inherited: Record<string, boolean> = {}
  for (const key of [...ATTRIBUTE_FIELDS, ...NUMBER_FIELDS]) {
    const own = variantSpec?.[key] ?? null
    values[key] = own ?? productSpec?.[key] ?? null
    inherited[key] = own === null
  }
  values.min_quantity ??= 1
  values.step_quantity ??= 1
  return { ...values, inherited } as ResolvedSpec
}
