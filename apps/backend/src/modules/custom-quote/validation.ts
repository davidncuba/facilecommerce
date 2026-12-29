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

export const customQuoteInputSchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().min(8).max(30),
  email: z.email().max(254),
  company: z.string().trim().max(120).optional(),
  purpose: z.enum(QUOTE_PURPOSES).optional(),
  approx_measure: z.string().trim().max(60).optional(),
  quantity: z.number().int().min(1).max(QUOTE_QUANTITY_MAX),
  with_brand: z.boolean().optional(),
  desired_date: z.iso.date().optional(),
  message: z.string().trim().max(2000).optional(),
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
