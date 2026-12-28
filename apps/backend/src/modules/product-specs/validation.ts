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

const attributeId = z.string().min(1).nullish()
const positiveInteger = z.number().int().min(1).nullish()
const measure = z.number().positive().multipleOf(0.01).nullish()

/**
 * Campo ausente ou null herda (variante) ou usa o padrão. A regra do múltiplo
 * só é conferida aqui quando os dois valores vêm na mesma entrada; quem grava
 * uma alteração parcial precisa validar o par resultante.
 */
export const specInputSchema = z
  .strictObject({
    material_id: attributeId,
    color_id: attributeId,
    window_type_id: attributeId,
    grammage_gsm: positiveInteger,
    assembled_length_cm: measure,
    assembled_width_cm: measure,
    assembled_height_cm: measure,
    min_quantity: positiveInteger,
    step_quantity: positiveInteger,
    production_days: positiveInteger,
  })
  .refine(
    ({ min_quantity, step_quantity }) =>
      min_quantity == null ||
      step_quantity == null ||
      min_quantity % step_quantity === 0,
    {
      message: "A quantidade mínima precisa ser múltiplo do passo.",
      path: ["min_quantity"],
    }
  )

export type AttributeValueInput = z.infer<typeof attributeValueInputSchema>
export type SpecInput = z.infer<typeof specInputSchema>
