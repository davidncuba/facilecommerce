import { z } from "@medusajs/framework/zod"

/** Limite das quantidades: folga sobre qualquer uso real, longe do int4. */
export const TIER_QUANTITY_MAX = 1_000_000

export type Tier = {
  min_quantity: number
  max_quantity: number | null
  discount_percent: number
}

const quantity = z.number().int().min(2).max(TIER_QUANTITY_MAX)

export const tierInputSchema = z.strictObject({
  min_quantity: quantity,
  max_quantity: quantity.nullable(),
  discount_percent: z.number().gt(0).lt(100),
})

/**
 * Faixas da loja: sem sobreposição nem buraco entre faixas, e só a última
 * pode ser aberta. Devolve as faixas ordenadas pelo mínimo.
 */
export const tiersInputSchema = z
  .array(tierInputSchema)
  .transform((tiers): Tier[] =>
    [...tiers].sort((a, b) => a.min_quantity - b.min_quantity)
  )
  .superRefine((tiers, ctx) => {
    tiers.forEach((tier, index) => {
      const label = `A faixa que começa em ${tier.min_quantity}`
      if (tier.max_quantity !== null && tier.max_quantity < tier.min_quantity) {
        ctx.addIssue({
          code: "custom",
          message: `${label} termina antes de começar.`,
        })
      }
      const next = tiers[index + 1]
      if (!next) {
        return
      }
      if (tier.max_quantity === null) {
        ctx.addIssue({
          code: "custom",
          message: `${label} é aberta, mas só a última faixa pode ser aberta.`,
        })
      } else if (next.min_quantity <= tier.max_quantity) {
        ctx.addIssue({
          code: "custom",
          message: `${label} se sobrepõe à que começa em ${next.min_quantity}.`,
        })
      } else if (next.min_quantity !== tier.max_quantity + 1) {
        ctx.addIssue({
          code: "custom",
          message: `Há um buraco entre ${tier.max_quantity} e ${next.min_quantity}: a próxima faixa precisa começar em ${tier.max_quantity + 1}.`,
        })
      }
    })
  })

export type TiersInput = z.infer<typeof tiersInputSchema>

/** Teto do preço unitário: folga sobre qualquer uso real. */
export const UNIT_AMOUNT_MAX = 999_999.99

const overrideInputSchema = z.strictObject({
  tier_min_quantity: quantity,
  // null apaga a sobrescrita da faixa.
  unit_amount: z
    .number()
    .positive()
    .max(UNIT_AMOUNT_MAX)
    .multipleOf(0.01)
    .nullable(),
})

export const overridesBodySchema = z.strictObject({
  overrides: z.array(overrideInputSchema).superRefine((overrides, ctx) => {
    const seen = new Set<number>()
    for (const { tier_min_quantity } of overrides) {
      if (seen.has(tier_min_quantity)) {
        ctx.addIssue({
          code: "custom",
          message: `A faixa ${tier_min_quantity} foi enviada mais de uma vez.`,
        })
      }
      seen.add(tier_min_quantity)
    }
  }),
})

export type OverridesInput = z.infer<typeof overridesBodySchema>

export const tiersBodySchema = z.strictObject({ tiers: tiersInputSchema })

export type TiersBody = z.infer<typeof tiersBodySchema>

export const applyToAllBodySchema = z.strictObject({
  from_variant_id: z.string().min(1),
})

export type ApplyToAllBody = z.infer<typeof applyToAllBodySchema>

export const overridesQuerySchema = z.object({
  orphaned: z.enum(["true", "false"]).optional(),
})

export type OverridesQuery = z.infer<typeof overridesQuerySchema>

export const STORE_IDS_MAX = 100

/** `ids=a,b` (ou `ids` repetido), sem vazios nem repetidos. */
export const storeVariantsQuerySchema = z.object({
  ids: z
    .union([z.string(), z.array(z.string())])
    .transform((value) => [
      ...new Set(
        [value]
          .flat()
          .flatMap((part) => part.split(","))
          .map((id) => id.trim())
          .filter(Boolean)
      ),
    ])
    .pipe(z.array(z.string()).min(1).max(STORE_IDS_MAX)),
})

export type StoreVariantsQuery = z.infer<typeof storeVariantsQuerySchema>
