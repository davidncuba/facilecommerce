import "server-only"

import { sdk } from "@lib/config"
import { getAuthHeaders } from "@lib/data/cookies"

import { variantAvailable, type VariantStockFields } from "./stock"

/**
 * Disponível de cada variante do produto, lido sem cache: o estoque muda a
 * cada venda e o seletor não pode deixar passar do que existe. O preço segue
 * o cache do catálogo; quem cobra é o servidor.
 */
export async function getVariantStock(
  productId: string
): Promise<Map<string, number | null>> {
  const { product } = await sdk.client.fetch<{
    product: { variants?: ({ id: string } & VariantStockFields)[] | null }
  }>(`/store/products/${encodeURIComponent(productId)}`, {
    method: "GET",
    query: {
      fields:
        "id,variants.id,+variants.inventory_quantity,+variants.manage_inventory,+variants.allow_backorder",
    },
    headers: { ...(await getAuthHeaders()) },
    cache: "no-store",
  })

  return new Map(
    (product.variants ?? []).map((variant) => [
      variant.id,
      variantAvailable(variant),
    ])
  )
}
