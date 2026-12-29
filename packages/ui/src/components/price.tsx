import { labelsFor } from "@facilecommerce/ui/lib/labels"
import { formatMoney } from "@facilecommerce/ui/lib/money"
import { cn } from "@facilecommerce/ui/lib/utils"

function Price({
  amount,
  currencyCode,
  locale,
  compareAtAmount,
  wholesaleAmount,
  className,
}: {
  amount: number
  currencyCode: string
  locale: string
  compareAtAmount?: number
  wholesaleAmount?: number
  className?: string
}) {
  const format = (value: number) => formatMoney(value, currencyCode, locale)
  const labels = labelsFor(locale)

  return (
    <div
      data-slot="price"
      className={cn(
        "flex flex-wrap items-baseline gap-x-2 gap-y-1 font-heading tabular-nums",
        className
      )}
    >
      {compareAtAmount !== undefined && compareAtAmount > amount && (
        <span className="text-sm text-muted-foreground">
          <span className="sr-only">{labels.previousPrice}</span>
          <s>{format(compareAtAmount)}</s>
        </span>
      )}
      <span className="text-lg font-bold text-foreground">
        {format(amount)}
      </span>
      {wholesaleAmount !== undefined && wholesaleAmount < amount && (
        <span className="rounded-sm bg-wholesale-muted px-2 py-0.5 text-sm font-bold text-wholesale">
          {labels.wholesale}
          {format(wholesaleAmount)}
        </span>
      )}
    </div>
  )
}

export { Price }
