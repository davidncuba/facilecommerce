import { Badge } from "@facilecommerce/ui/components/badge"
import { formatMoney } from "@facilecommerce/ui/lib/money"
import { hasWholesale } from "@lib/yespack/cart-messages"
import { STORE_CURRENCY, STORE_LOCALE } from "@lib/yespack/region-constants"
import type { HttpTypes } from "@medusajs/types"

const money = (amount: number) =>
  formatMoney(amount, STORE_CURRENCY, STORE_LOCALE)

// Só o que o resumo lê: serve para o carrinho e para o pedido confirmado.
type SummaryLine = Pick<
  HttpTypes.StoreCartLineItem,
  | "id"
  | "created_at"
  | "title"
  | "quantity"
  | "unit_price"
  | "total"
  | "metadata"
> & {
  // No pedido vêm como `null` quando vazios; no carrinho, ausentes.
  product_title?: string | null
  variant_title?: string | null
}

type SummaryCart = Pick<
  HttpTypes.StoreCart,
  | "item_subtotal"
  | "discount_total"
  | "shipping_total"
  | "total"
> & {
  items?: SummaryLine[] | null
  promotions?: HttpTypes.StoreCart["promotions"]
  shipping_methods?: unknown[] | null
}

/**
 * Resumo do pedido com os valores do carrinho do servidor: linhas (com a
 * faixa de atacado que o Medusa aplicou), cupons, subtotal, frete e total.
 */
export default function CheckoutSummary({ cart }: { cart: SummaryCart }) {
  const items = [...(cart.items ?? [])].sort(
    (a, b) =>
      new Date(a.created_at ?? 0).getTime() -
      new Date(b.created_at ?? 0).getTime()
  )
  const codes = (cart.promotions ?? [])
    .filter((promotion) => !promotion.is_automatic && promotion.code)
    .map((promotion) => promotion.code as string)
  const discount = cart.discount_total ?? 0
  const hasShipping = (cart.shipping_methods ?? []).length > 0

  return (
    <div className="flex flex-col gap-4">
      <h2 className="font-heading text-lg font-bold">Resumo do pedido</h2>
      <ul className="flex flex-col divide-y divide-border">
        {items.map((item) => {
          const tierMin = hasWholesale(item)

          return (
            <li key={item.id} className="flex flex-col gap-1 py-3 text-sm">
              <div className="flex justify-between gap-3">
                <span className="min-w-0 font-medium break-words">
                  {item.product_title ?? item.title}
                </span>
                <span className="shrink-0 tabular-nums">
                  {money(item.total ?? item.unit_price * item.quantity)}
                </span>
              </div>
              {item.variant_title && (
                <span className="text-muted-foreground">
                  {item.variant_title}
                </span>
              )}
              <span className="flex flex-wrap items-center gap-2 text-muted-foreground tabular-nums">
                {item.quantity} × {money(item.unit_price)}
                {tierMin !== null && (
                  <>
                    <Badge variant="wholesale">atacado</Badge>
                    <span>faixa a partir de {tierMin} caixas</span>
                  </>
                )}
              </span>
            </li>
          )
        })}
      </ul>

      <dl className="flex flex-col gap-2 border-t border-border pt-3 text-sm tabular-nums">
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Subtotal</dt>
          <dd>{money(cart.item_subtotal ?? 0)}</dd>
        </div>
        {codes.length > 0 && (
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">Cupom</dt>
            <dd className="min-w-0 break-words text-right">{codes.join(", ")}</dd>
          </div>
        )}
        {discount > 0 && (
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">Descontos</dt>
            <dd className="text-success">− {money(discount)}</dd>
          </div>
        )}
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Frete</dt>
          <dd className={hasShipping ? undefined : "text-muted-foreground"}>
            {hasShipping ? money(cart.shipping_total ?? 0) : "a escolher"}
          </dd>
        </div>
        <div className="flex justify-between gap-4 border-t border-border pt-2 text-base">
          <dt className="font-medium">Total</dt>
          <dd className="font-heading font-bold">{money(cart.total ?? 0)}</dd>
        </div>
      </dl>
    </div>
  )
}
