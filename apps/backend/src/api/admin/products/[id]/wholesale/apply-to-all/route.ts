import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { ApplyToAllBody } from "../../../../../../modules/wholesale/validation"
import { applyWholesaleOverridesToAllWorkflow } from "../../../../../../workflows/wholesale/save-overrides"

export async function POST(
  req: MedusaRequest<ApplyToAllBody>,
  res: MedusaResponse
) {
  const { result } = await applyWholesaleOverridesToAllWorkflow(req.scope).run({
    input: {
      product_id: req.params.id,
      from_variant_id: req.validatedBody.from_variant_id,
    },
  })
  res.json(result)
}
