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
