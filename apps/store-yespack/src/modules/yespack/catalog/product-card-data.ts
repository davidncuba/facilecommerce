import type { WholesaleTier } from "@facilecommerce/ui/lib/wholesale"
import { measureLabel } from "@lib/yespack/measure"
import { isSoldOut } from "@lib/yespack/quantity"
import type { VariantSpecView } from "@lib/yespack/specs"
import { HttpTypes } from "@medusajs/types"

export type ProductCardData = {
  href: string
  title: string
  imageUrl: string | null
  imageAlt: string
  subtitle?: string
  price: number
  wholesaleFromQuantity?: number
  wholesaleFromAmount?: number
  soldOut: boolean
}

/** Preço base (quantidade 1, sem faixa) da variante, ou `null` sem preço. */
export const basePrice = (
  variant: HttpTypes.StoreProductVariant
): number | null => {
  const amount = variant.calculated_price?.calculated_amount

  return typeof amount === "number" ? amount : null
}

/** Disponível para venda; `null` é sem limite (sem controle ou sob encomenda). */
const available = (variant: HttpTypes.StoreProductVariant): number | null =>
  variant.manage_inventory === false || variant.allow_backorder
    ? null
    : variant.inventory_quantity ?? null

/**
 * Dados do card de lista: o preço é o menor preço base entre as variantes, e a
 * medida e o selo de atacado são os dessa variante. `null` quando nenhuma
 * variante tem preço na região (não há o que mostrar).
 */
export function toCardData(
  product: HttpTypes.StoreProduct,
  tiersByVariant: Map<string, WholesaleTier[]>,
  specsByVariant: Map<string, VariantSpecView> = new Map()
): ProductCardData | null {
  const variants = product.variants ?? []

  const cheapest = variants.reduce<{
    variant: HttpTypes.StoreProductVariant
    price: number
  } | null>((best, variant) => {
    const price = basePrice(variant)

    return price !== null && (!best || price < best.price)
      ? { variant, price }
      : best
  }, null)

  if (!cheapest) {
    return null
  }

  const spec = specsByVariant.get(cheapest.variant.id)
  const firstTier = tiersByVariant.get(cheapest.variant.id)?.[0]

  const soldOut = variants.every((variant) => {
    const variantSpec = specsByVariant.get(variant.id)

    return isSoldOut(
      available(variant),
      variantSpec?.minQuantity ?? 1,
      variantSpec?.stepQuantity ?? 1
    )
  })

  return {
    href: `/produto/${product.handle}`,
    title: product.title,
    imageUrl: product.thumbnail ?? product.images?.[0]?.url ?? null,
    imageAlt: product.title,
    subtitle: (spec && measureLabel(spec)) ?? undefined,
    price: cheapest.price,
    wholesaleFromQuantity: firstTier?.minQuantity,
    wholesaleFromAmount: firstTier?.unitAmount,
    soldOut,
  }
}
