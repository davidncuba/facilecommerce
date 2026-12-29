import { Button } from "@facilecommerce/ui/components/button"
import { formatMoney } from "@facilecommerce/ui/lib/money"
import { STORE_CURRENCY, STORE_LOCALE } from "@lib/yespack/region-constants"
import Link from "next/link"

/** O checkout continua com país na URL até a Fase 3. */
export const CHECKOUT_HREF = "/br/checkout?step=address"

const money = (amount: number) =>
  formatMoney(amount, STORE_CURRENCY, STORE_LOCALE)

/** Resumo do carrinho com os valores que o Medusa calculou. */
export default function CartTotals({
  subtotal,
  discount,
  total,
}: {
  /** Itens antes dos descontos. */
  subtotal: number
  discount: number
  total: number
}) {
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
          <dd className="text-muted-foreground">
            frete calculado na próxima etapa
          </dd>
        </div>
        <div className="flex justify-between gap-4 border-t border-border pt-2 text-base">
          <dt className="font-medium">Total</dt>
          <dd className="font-heading font-bold">{money(total)}</dd>
        </div>
      </dl>
      <Button asChild size="lg" className="w-full">
        <Link href={CHECKOUT_HREF}>Finalizar compra</Link>
      </Button>
    </div>
  )
}
