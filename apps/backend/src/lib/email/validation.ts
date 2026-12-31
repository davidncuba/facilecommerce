import { z } from "@medusajs/framework/zod"

/** Corpo de `POST /admin/orders/:id/emails/resend`. O aviso ao dono não tem reenvio. */
export const resendEmailSchema = z.strictObject({
  kind: z.enum(["order_confirmed", "order_shipped", "order_canceled"]),
  fulfillment_id: z.string().optional(),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email({ error: "Informe um e-mail válido." }))
    .optional(),
})

export type ResendEmailInput = z.infer<typeof resendEmailSchema>
