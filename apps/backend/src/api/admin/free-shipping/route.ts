import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { FreeShippingRule } from "../../../lib/shipping/free-shipping"
import { FREE_SHIPPING_MODULE } from "../../../modules/free-shipping"
import type FreeShippingModuleService from "../../../modules/free-shipping/service"
import type { FreeShippingRuleBody } from "../../../modules/free-shipping/validation"
import { saveFreeShippingRuleWorkflow } from "../../../workflows/free-shipping/save-free-shipping-rule"

/** O que o admin vê enquanto a regra nunca foi salva. */
const NO_RULE: FreeShippingRule = {
  enabled: false,
  min_subtotal: null,
  starts_on: null,
  ends_on: null,
  states: [],
}

const loadRule = async (req: MedusaRequest) =>
  (await req.scope
    .resolve<FreeShippingModuleService>(FREE_SHIPPING_MODULE)
    .retrieveRule()) ?? NO_RULE

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.json({ rule: await loadRule(req) })
}

export async function POST(
  req: MedusaRequest<FreeShippingRuleBody>,
  res: MedusaResponse
) {
  await saveFreeShippingRuleWorkflow(req.scope).run({
    input: req.validatedBody,
  })
  res.json({ rule: await loadRule(req) })
}
