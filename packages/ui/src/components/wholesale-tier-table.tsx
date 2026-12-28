import { formatMoney } from "@facilecommerce/ui/lib/money"
import { cn } from "@facilecommerce/ui/lib/utils"
import {
  getActiveTier,
  type WholesaleTier,
} from "@facilecommerce/ui/lib/wholesale"

const rangeLabel = ({ minQuantity, maxQuantity }: WholesaleTier) => {
  if (maxQuantity === null) return `${minQuantity} ou mais`
  if (maxQuantity === minQuantity) return `${minQuantity}`
  return `${minQuantity} a ${maxQuantity}`
}

function WholesaleTierTable({
  tiers,
  currencyCode,
  locale,
  activeQuantity,
  className,
}: {
  tiers: WholesaleTier[]
  currencyCode: string
  locale: string
  activeQuantity?: number
  className?: string
}) {
  const active =
    activeQuantity === undefined ? null : getActiveTier(tiers, activeQuantity)

  return (
    <table
      data-slot="wholesale-tier-table"
      className={cn("w-full border border-border text-sm", className)}
    >
      <caption className="sr-only">Preços de atacado por quantidade</caption>
      <thead className="bg-muted text-muted-foreground">
        <tr>
          <th scope="col" className="px-3 py-2 text-left font-medium">
            Quantidade
          </th>
          <th scope="col" className="px-3 py-2 text-right font-medium">
            Preço por caixa
          </th>
        </tr>
      </thead>
      <tbody>
        {[...tiers]
          .sort((a, b) => a.minQuantity - b.minQuantity)
          .map((tier) => (
            <tr
              key={tier.minQuantity}
              aria-current={tier === active ? "true" : undefined}
              className={cn(
                "border-t border-border",
                tier === active && "bg-wholesale-muted font-bold text-wholesale"
              )}
            >
              <td className="px-3 py-2 tabular-nums">{rangeLabel(tier)}</td>
              <td className="px-3 py-2 text-right font-heading tabular-nums">
                {formatMoney(tier.unitAmount, currencyCode, locale)}
              </td>
            </tr>
          ))}
      </tbody>
    </table>
  )
}

export { WholesaleTierTable }
