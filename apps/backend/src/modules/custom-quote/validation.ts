import { z } from "@medusajs/framework/zod"

export const QUOTE_PURPOSES = [
  "docinhos",
  "ovo_de_colher",
  "presente",
  "outro",
] as const

export const QUOTE_STATUSES = [
  "novo",
  "em_contato",
  "fechado",
  "perdido",
] as const

export const QUOTE_QUANTITY_MAX = 1_000_000

/** O formulário da loja manda "" nos campos deixados em branco. */
const optionalBlank = <T extends z.ZodType>(schema: T) =>
  z
    .preprocess(
      (value) =>
        typeof value === "string" && !value.trim() ? undefined : value,
      schema.optional()
    )
    .optional()

export const customQuoteInputSchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().min(8).max(30),
  email: z.email().max(254),
  company: optionalBlank(z.string().trim().max(120)),
  purpose: optionalBlank(z.enum(QUOTE_PURPOSES)),
  approx_measure: optionalBlank(z.string().trim().max(60)),
  quantity: z.number().int().min(1).max(QUOTE_QUANTITY_MAX),
  with_brand: z.boolean().optional(),
  desired_date: optionalBlank(z.iso.date()),
  message: optionalBlank(z.string().trim().max(2000)),
  // Honeypot: campo escondido no formulário, que só um robô preenche.
  website: z.string().optional(),
})

export type CustomQuoteInput = z.infer<typeof customQuoteInputSchema>

export const customQuoteStatusSchema = z.strictObject({
  status: z.enum(QUOTE_STATUSES),
})

export type CustomQuoteStatusInput = z.infer<typeof customQuoteStatusSchema>

export const customQuoteQuerySchema = z.object({
  status: z.enum(QUOTE_STATUSES).optional(),
})
