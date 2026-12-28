import {
  MedusaResponse,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import { MedusaError, ProductStatus } from "@medusajs/framework/utils"
import { loadProductWithSpecs } from "../../../../../lib/product-specs/load"
import {
  resolveVariantSpec,
  toSpecFields,
} from "../../../../../lib/product-specs/resolve"

export async function GET(req: MedusaStoreRequest, res: MedusaResponse) {
  const { id } = req.params
  const channelIds = req.publishable_key_context.sales_channel_ids
  const product = await loadProductWithSpecs(req.scope, id)

  // Rascunho ou fora dos canais da chave responde como inexistente.
  const visible =
    product.status === ProductStatus.PUBLISHED &&
    product.sales_channels?.some((channel: { id: string }) =>
      channelIds.includes(channel.id)
    )
  if (!visible) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Produto ${id} não encontrado.`
    )
  }

  const productSpec = toSpecFields(product.product_spec)
  res.json({
    variants: product.variants.map((variant: any) => {
      const { inherited, ...spec } = resolveVariantSpec(
        productSpec,
        toSpecFields(variant.variant_spec)
      )
      return {
        variant_id: variant.id,
        spec,
        weight: variant.weight,
        length: variant.length,
        width: variant.width,
        height: variant.height,
      }
    }),
  })
}
