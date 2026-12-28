import {
  MedusaResponse,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import {
  ContainerRegistrationKeys,
  ProductStatus,
} from "@medusajs/framework/utils"
import { loadCurrentStoreProfile } from "../../../../lib/store-profile"
import { loadVariantPrices } from "../../../../lib/wholesale/load"
import type { StoreVariantsQuery } from "../../../../modules/wholesale/validation"

/** Faixas de preço por variante, na moeda da loja. */
export async function GET(req: MedusaStoreRequest, res: MedusaResponse) {
  const { ids } = req.validatedQuery as unknown as StoreVariantsQuery
  const channelIds = req.publishable_key_context.sales_channel_ids
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "product_variant",
    fields: ["id", "product.status", "product.sales_channels.id"],
    filters: { id: ids },
  })

  // Variante de rascunho ou fora dos canais da chave é omitida, como se não
  // existisse.
  const visible = new Set(
    (data as any[])
      .filter(
        (variant) =>
          variant.product?.status === ProductStatus.PUBLISHED &&
          variant.product.sales_channels?.some((channel: { id: string }) =>
            channelIds.includes(channel.id)
          )
      )
      .map((variant) => variant.id as string)
  )
  const variantIds = ids.filter((id) => visible.has(id))
  const prices = loadCurrentStoreProfile().features.wholesale
    ? await loadVariantPrices(req.scope, variantIds)
    : null

  res.json({
    variants: variantIds.map((variant_id) => ({
      variant_id,
      tiers: prices?.get(variant_id)?.tiers ?? [],
    })),
  })
}
