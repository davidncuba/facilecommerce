import "server-only"

import type { WholesaleTier } from "@facilecommerce/ui/lib/wholesale"
import { getProductSpecs, type VariantSpecView } from "@lib/yespack/specs"
import { getVariantTiers } from "@lib/yespack/wholesale"
import { HttpTypes } from "@medusajs/types"

import { type ProductCardData, toCardData } from "./product-card-data"

/** Campos de produto que o card precisa (preço, estoque e foto). */
export const CARD_PRODUCT_FIELDS =
  "id,handle,title,thumbnail,*images,*variants.calculated_price,+variants.inventory_quantity,+variants.manage_inventory,+variants.allow_backorder"

/**
 * Faixas de atacado das variantes. Com a API fora do ar a lista segue sem
 * selo, em vez de quebrar a página.
 */
export async function loadVariantTiers(
  products: HttpTypes.StoreProduct[]
): Promise<Map<string, WholesaleTier[]>> {
  const ids = products.flatMap((product) =>
    (product.variants ?? []).map((variant) => variant.id)
  )

  if (ids.length === 0) {
    return new Map()
  }

  return getVariantTiers(ids).catch((error: unknown) => {
    console.error("[catálogo] faixas de atacado indisponíveis:", error)
    return new Map()
  })
}

/** Especificações de um produto; sem elas o card fica sem medida. */
const loadSpecs = (productId: string): Promise<Map<string, VariantSpecView>> =>
  getProductSpecs(productId).catch((error: unknown) => {
    console.error(`[catálogo] especificações do produto ${productId}:`, error)
    return new Map()
  })

export async function loadCardData(
  products: HttpTypes.StoreProduct[]
): Promise<ProductCardData[]> {
  const [tiers, specs] = await Promise.all([
    loadVariantTiers(products),
    Promise.all(products.map((product) => loadSpecs(product.id))),
  ])

  return products
    .map((product, index) => toCardData(product, tiers, specs[index]))
    .filter((card): card is ProductCardData => card !== null)
}
