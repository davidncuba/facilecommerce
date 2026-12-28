import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { loadAdminVariantOverrides } from "../../../../../lib/wholesale/load"
import type { OverridesInput } from "../../../../../modules/wholesale/validation"
import { saveWholesaleOverridesWorkflow } from "../../../../../workflows/wholesale/save-overrides"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.json(await loadAdminVariantOverrides(req.scope, req.params.variant_id))
}

export async function POST(
  req: MedusaRequest<OverridesInput>,
  res: MedusaResponse
) {
  const { variant_id } = req.params
  await saveWholesaleOverridesWorkflow(req.scope).run({
    input: { ...req.validatedBody, variant_id },
  })
  res.json(await loadAdminVariantOverrides(req.scope, variant_id))
}
