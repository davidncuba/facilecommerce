import { z } from "@medusajs/framework/zod"

export const ATTRIBUTE_KINDS = ["material", "color", "window_type"] as const
export const ATTRIBUTE_STATUSES = ["active", "review"] as const

/** Minúsculo, sem acento e com espaços trocados por `-`. */
export function slugifyAttribute(label: string): string {
  return label
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
}

export const attributeValueInputSchema = z.strictObject({
  kind: z.enum(ATTRIBUTE_KINDS),
  label: z
    .string()
    .trim()
    .refine((label) => slugifyAttribute(label) !== "", "O rótulo é obrigatório."),
  status: z.enum(ATTRIBUTE_STATUSES).optional(),
})

export const attributeValueUpdateSchema = attributeValueInputSchema
  .pick({ label: true, status: true })
  .partial()

export const attributeValueQuerySchema = z.object({
  kind: z.enum(ATTRIBUTE_KINDS).optional(),
  status: z.enum(ATTRIBUTE_STATUSES).optional(),
})

/** Limite dos campos inteiros: folga sobre qualquer uso real, longe do int4. */
export const SPEC_INTEGER_MAX = 100_000
/** As medidas são colunas `real`: exatas até 6 dígitos significativos. */
export const SPEC_MEASURE_MAX = 9999.99

const attributeId = z.string().min(1).nullish()
const positiveInteger = z.number().int().min(1).max(SPEC_INTEGER_MAX).nullish()
const measure = z
  .number()
  .positive()
  .max(SPEC_MEASURE_MAX)
  .multipleOf(0.01)
  .nullish()

/**
 * Campos sem a regra do múltiplo, para quem a confere sobre os valores
 * resolvidos (a gravação pela API, que sabe dizer qual variante a viola).
 */
export const specFieldsSchema = z.strictObject({
  material_id: attributeId,
  color_id: attributeId,
  window_type_id: attributeId,
  grammage_gsm: positiveInteger,
  assembled_length_cm: measure,
  assembled_width_cm: measure,
  assembled_height_cm: measure,
  min_quantity: positiveInteger,
  step_quantity: positiveInteger,
  // 0 = sai na hora.
  production_days: z.number().int().min(0).max(SPEC_INTEGER_MAX).nullish(),
})

/**
 * Campo ausente ou null herda (variante) ou usa o padrão. A regra do múltiplo
 * só é conferida aqui quando os dois valores vêm na mesma entrada; quem grava
 * uma alteração parcial precisa validar o par resultante.
 */
export const specInputSchema = specFieldsSchema.refine(
  ({ min_quantity, step_quantity }) =>
    min_quantity == null ||
    step_quantity == null ||
    min_quantity % step_quantity === 0,
  {
    message: "A quantidade mínima precisa ser múltiplo do passo.",
    path: ["min_quantity"],
  }
)

export const productSpecsInputSchema = z.strictObject({
  product: specFieldsSchema.optional(),
  variants: z
    .array(
      z.strictObject({
        variant_id: z.string().min(1),
        spec: specFieldsSchema,
      })
    )
    .optional(),
})

/** Troca de um valor de opção Cor/Visor pelo rótulo da lista. */
export const attributeOptionSwapSchema = z.strictObject({
  value_id: z.string().min(1),
  label: z.string().trim().min(1),
})

export type AttributeValueInput = z.infer<typeof attributeValueInputSchema>
export type AttributeValueUpdate = z.infer<typeof attributeValueUpdateSchema>
export type SpecInput = z.infer<typeof specInputSchema>
export type ProductSpecsInput = z.infer<typeof productSpecsInputSchema>
export type AttributeOptionSwap = z.infer<typeof attributeOptionSwapSchema>
