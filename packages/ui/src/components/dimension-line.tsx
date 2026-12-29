import { cn } from "@facilecommerce/ui/lib/utils"

/** Linha de cota sob a prévia do produto. */
function DimensionLine({
  valueMm,
  label,
  locale = "pt-BR",
  className,
}: {
  valueMm: number
  label: string
  locale?: string
  className?: string
}) {
  const measure = `${new Intl.NumberFormat(locale).format(valueMm)} mm`

  return (
    <div
      data-slot="dimension-line"
      role="img"
      aria-label={`${label}: ${measure}`}
      className={cn("flex w-full items-center gap-2 text-foreground", className)}
    >
      <span aria-hidden className="h-3 flex-1 border-l border-current bg-[linear-gradient(currentColor,currentColor)] bg-[length:100%_1px] bg-center bg-no-repeat" />
      <span className="text-sm font-medium whitespace-nowrap tabular-nums">
        {measure}
      </span>
      <span aria-hidden className="h-3 flex-1 border-r border-current bg-[linear-gradient(currentColor,currentColor)] bg-[length:100%_1px] bg-center bg-no-repeat" />
    </div>
  )
}

export { DimensionLine }
