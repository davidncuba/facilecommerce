import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { loadAdminProductSpecs } from "../../../../../lib/product-specs/load"
import { ProductSpecsInput } from "../../../../../modules/product-specs/validation"
import { upsertProductSpecsWorkflow } from "../../../../../workflows/product-specs/upsert-product-specs"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.json(await loadAdminProductSpecs(req.scope, req.params.id))
}

export async function POST(
  req: MedusaRequest<ProductSpecsInput>,
  res: MedusaResponse
) {
  await upsertProductSpecsWorkflow(req.scope).run({
    input: { ...req.validatedBody, product_id: req.params.id },
  })
  res.json(await loadAdminProductSpecs(req.scope, req.params.id))
}
