import { MedusaResponse, MedusaStoreRequest } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

/**
 * Atributos ativos (material, cor e visor), para os rótulos dos filtros da
 * loja. Os em revisão ficam de fora.
 */
export async function GET(req: MedusaStoreRequest, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "attribute_value",
    fields: ["kind", "slug", "label"],
    filters: { status: "active" },
  })

  res.json({
    attribute_values: data.map(({ kind, slug, label }) => ({
      kind,
      slug,
      label,
    })),
  })
}
