/** Campos de estoque de uma variante, como o starter os pede ao Medusa. */
export type VariantStockFields = {
  inventory_quantity?: number | null
  manage_inventory?: boolean | null
  allow_backorder?: boolean | null
}

/** Disponível para venda; `null` é sem limite (sem controle ou sob encomenda). */
export const variantAvailable = (variant: VariantStockFields): number | null =>
  variant.manage_inventory === false || variant.allow_backorder
    ? null
    : variant.inventory_quantity ?? null

type CartLike = {
  items?: { variant_id?: string | null; quantity: number }[] | null
} | null

/** Caixas da variante já no carrinho, somando todas as linhas dela. */
export const quantityInCart = (
  cart: CartLike | undefined,
  variantId: string
): number =>
  (cart?.items ?? [])
    .filter((item) => item.variant_id === variantId)
    .reduce((total, item) => total + item.quantity, 0)
