import { z } from "@medusajs/framework/zod"
import { BR_STATES } from "../../lib/shipping/regions-br"

const day = z.iso.date("Informe uma data válida.").nullable()

export const freeShippingRuleSchema = z
  .strictObject({
    enabled: z.boolean(),
    min_subtotal: z.number().nonnegative().multipleOf(0.01).nullable(),
    starts_on: day,
    ends_on: day,
    states: z
      .array(z.enum(BR_STATES, "UF inválida."))
      .transform((states) => [...new Set(states)]),
  })
  .superRefine(({ starts_on, ends_on }, ctx) => {
    if (starts_on && ends_on && ends_on < starts_on) {
      ctx.addIssue({
        code: "custom",
        message: "A data final é anterior à inicial.",
      })
    }
  })

export type FreeShippingRuleBody = z.infer<typeof freeShippingRuleSchema>
