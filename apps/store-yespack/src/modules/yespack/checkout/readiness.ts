import {
  quantityInCart,
  variantAvailable,
  type VariantStockFields,
} from "@lib/yespack/stock"
import { lineMax } from "@modules/yespack/cart/line-max"

type ReadinessLine = {
  id: string
  variant_id?: string | null
  quantity: number
  variant?: VariantStockFields | null
}

type ReadinessCart = { items?: ReadinessLine[] | null } | null | undefined

/**
 * O que a página lê fresco, como no `/carrinho`: o disponível por variante
 * (`getVariantStock`) e o mínimo e o passo da ficha técnica. Sem eles valem o
 * estoque que veio no carrinho e mínimo e passo 1.
 */
export type ReadinessContext = {
  stock?: Map<string, number | null>
  specs?: Map<string, { minQuantity: number; stepQuantity: number }>
}

export type CheckoutReadiness = { ready: true } | { ready: false; reason: string }

/** Máximo vendável da linha (`null` sem limite): a mesma conta do `/carrinho`. */
export function cartLineMax(
  cart: ReadinessCart,
  item: ReadinessLine,
  { stock, specs }: ReadinessContext = {}
): number | null {
  const variantId = item.variant_id ?? ""
  const spec = specs?.get(variantId)

  return lineMax({
    available: stock?.has(variantId)
      ? stock.get(variantId) ?? null
      : variantAvailable(item.variant ?? {}),
    otherLines: quantityInCart(cart, variantId) - item.quantity,
    min: spec?.minQuantity ?? 1,
    step: spec?.stepQuantity ?? 1,
  })
}

/**
 * Se o carrinho pode ir para a conclusão. O estoque é limite duro: com alguma
 * linha acima dele (ou esgotada), o backend recusaria depois.
 */
export function checkoutReadiness(
  cart: ReadinessCart,
  context: ReadinessContext = {}
): CheckoutReadiness {
  const items = cart?.items ?? []

  if (items.length === 0) {
    return { ready: false, reason: "Seu carrinho está vazio." }
  }

  const blocked = items.some((item) => {
    const max = cartLineMax(cart, item, context)
    return max !== null && item.quantity > max
  })

  return blocked
    ? {
        ready: false,
        reason: "Ajuste as quantidades em vermelho antes de finalizar.",
      }
    : { ready: true }
}
