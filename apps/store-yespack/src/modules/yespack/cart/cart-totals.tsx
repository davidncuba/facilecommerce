"use client"

import { Button } from "@facilecommerce/ui/components/button"
import { formatMoney } from "@facilecommerce/ui/lib/money"
import { useCartPending } from "@lib/yespack/cart-pending"
import { STORE_CURRENCY, STORE_LOCALE } from "@lib/yespack/region-constants"
import { Loader2 } from "lucide-react"
import Link from "next/link"

export const CHECKOUT_HREF = "/checkout"

const BLOCKED_REASON = "Ajuste as quantidades em vermelho antes de finalizar."
const BLOCKED_REASON_ID = "cart-checkout-blocked"

const money = (amount: number) =>
  formatMoney(amount, STORE_CURRENCY, STORE_LOCALE)

/**
 * Resumo do carrinho com os valores que o Medusa calculou. O total é o dos
 * itens com os descontos, mais o frete só depois de um escolhido. Com uma
 * quantidade ainda por salvar, Finalizar compra espera: o checkout leria o
 * carrinho de antes.
 */
export default function CartTotals({
  subtotal,
  discount,
  shipping = null,
  blocked,
}: {
  /** Itens antes dos descontos. */
  subtotal: number
  discount: number
  /** Valor da entrega escolhida, ou `null` sem nenhuma. */
  shipping?: number | null
  /** Alguma linha acima do estoque ou esgotada: o checkout fica fechado. */
  blocked: boolean
}) {
  const total = Math.max(0, subtotal - discount) + (shipping ?? 0)
  const saving = useCartPending()

  return (
    <div className="flex flex-col gap-4">
      <dl className="flex flex-col gap-2 text-sm tabular-nums">
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Subtotal</dt>
          <dd>{money(subtotal)}</dd>
        </div>
        {discount > 0 && (
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">Descontos</dt>
            <dd className="text-success">− {money(discount)}</dd>
          </div>
        )}
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Frete</dt>
          <dd className={shipping === null ? "text-muted-foreground" : undefined}>
            {shipping === null
              ? "frete calculado na próxima etapa"
              : money(shipping)}
          </dd>
        </div>
        <div className="flex justify-between gap-4 border-t border-border pt-2 text-base">
          <dt className="font-medium">Total</dt>
          <dd className="font-heading font-bold">{money(total)}</dd>
        </div>
      </dl>
      {blocked ? (
        <>
          <Button
            size="lg"
            className="w-full"
            disabled
            aria-describedby={BLOCKED_REASON_ID}
          >
            Finalizar compra
          </Button>
          <p
            id={BLOCKED_REASON_ID}
            className="text-sm font-medium text-destructive"
          >
            {BLOCKED_REASON}
          </p>
        </>
      ) : saving ? (
        <Button size="lg" className="w-full" disabled aria-busy="true">
          <Loader2 aria-hidden="true" className="size-4 animate-spin" />
          Finalizar compra
        </Button>
      ) : (
        <Button asChild size="lg" className="w-full">
          <Link href={CHECKOUT_HREF}>Finalizar compra</Link>
        </Button>
      )}
    </div>
  )
}
