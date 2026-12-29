import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data, metadata } = await query.graph({
    entity: "custom_quote",
    ...req.queryConfig,
    filters: req.filterableFields,
  })
  res.json({
    custom_quotes: data,
    count: metadata?.count,
    limit: metadata?.take,
    offset: metadata?.skip,
  })
}
