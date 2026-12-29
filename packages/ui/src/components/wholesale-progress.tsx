import { formatMoney } from "@facilecommerce/ui/lib/money"
import { cn } from "@facilecommerce/ui/lib/utils"
import {
  getActiveTier,
  getNextTier,
  type WholesaleTier,
} from "@facilecommerce/ui/lib/wholesale"

function WholesaleProgress({
  tiers,
  quantity,
  unit = "caixas",
  unitSingular = unit === "caixas" ? "caixa" : unit,
  currencyCode = "brl",
  locale = "pt-BR",
  className,
}: {
  tiers: WholesaleTier[]
  quantity: number
  unit?: string
  unitSingular?: string
  currencyCode?: string
  locale?: string
  className?: string
}) {
  // sem faixas, ou todas pelo mesmo preço, não há desconto a mostrar
  if (tiers.every((tier) => tier.unitAmount === tiers[0]?.unitAmount)) {
    return null
  }

  const active = getActiveTier(tiers, quantity)
  // só incentiva faixas que de fato baixam o preço
  const next = getNextTier(
    active
      ? tiers.filter((tier) => tier.unitAmount < active.unitAmount)
      : tiers,
    quantity
  )
  // abaixo da primeira faixa e sem próxima mais barata, não há o que dizer
  if (!next && !active) return null

  return (
    <p
      data-slot="wholesale-progress"
      aria-live="polite"
      className={cn(
        "rounded-md bg-wholesale-muted px-3 py-2 text-sm font-medium text-wholesale tabular-nums",
        className
      )}
    >
      {next ? (
        <>
          {next.missing === 1 ? "Falta" : "Faltam"} {next.missing}{" "}
          {next.missing === 1 ? unitSingular : unit} para o preço de atacado (
          <span className="font-heading">
            {formatMoney(next.tier.unitAmount, currencyCode, locale)}
          </span>{" "}
          cada)
        </>
      ) : (
        "Você já está no melhor preço de atacado"
      )}
    </p>
  )
}

export { WholesaleProgress }
