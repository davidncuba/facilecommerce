import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { AttributeValueInput } from "../../../modules/product-specs/validation"
import { createAttributeValueWorkflow } from "../../../workflows/product-specs/attribute-values"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data, metadata } = await query.graph({
    entity: "attribute_value",
    ...req.queryConfig,
    filters: req.filterableFields,
  })
  res.json({
    attribute_values: data,
    count: metadata?.count,
    limit: metadata?.take,
    offset: metadata?.skip,
  })
}

export async function POST(
  req: MedusaRequest<AttributeValueInput>,
  res: MedusaResponse
) {
  const { result } = await createAttributeValueWorkflow(req.scope).run({
    input: req.validatedBody,
  })
  res.json({ attribute_value: result })
}
