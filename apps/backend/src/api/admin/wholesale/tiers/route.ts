import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { loadAdminTiers } from "../../../../lib/wholesale/load"
import type { TiersBody } from "../../../../modules/wholesale/validation"
import { saveWholesaleTiersWorkflow } from "../../../../workflows/wholesale/save-tiers"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.json(await loadAdminTiers(req.scope))
}

export async function POST(
  req: MedusaRequest<TiersBody>,
  res: MedusaResponse
) {
  await saveWholesaleTiersWorkflow(req.scope).run({ input: req.validatedBody })
  res.json(await loadAdminTiers(req.scope))
}
