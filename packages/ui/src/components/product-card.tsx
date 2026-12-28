import { Price } from "@facilecommerce/ui/components/price"
import { formatMoney } from "@facilecommerce/ui/lib/money"
import { cn } from "@facilecommerce/ui/lib/utils"
import { Package } from "lucide-react"

function ProductCard({
  href,
  title,
  imageUrl,
  imageAlt,
  subtitle,
  price,
  wholesaleFromAmount,
  wholesaleFromQuantity,
  currencyCode = "brl",
  locale = "pt-BR",
  className,
}: {
  href: string
  title: string
  imageUrl?: string | null
  imageAlt: string
  subtitle?: string
  price: number
  wholesaleFromAmount?: number
  wholesaleFromQuantity?: number
  currencyCode?: string
  locale?: string
  className?: string
}) {
  return (
    <a
      data-slot="product-card"
      href={href}
      className={cn(
        "group flex min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-card text-card-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        className
      )}
    >
      {imageUrl ? (
        <img
          src={imageUrl}
          alt={imageAlt}
          loading="lazy"
          className="aspect-square w-full object-cover"
        />
      ) : (
        <div
          data-testid="product-card-placeholder"
          aria-hidden
          className="flex aspect-square w-full items-center justify-center bg-muted text-muted-foreground"
        >
          <Package className="size-6" />
        </div>
      )}
      <div className="flex flex-col gap-1 p-3">
        <h3 className="line-clamp-2 font-heading text-sm font-bold break-words group-hover:underline">
          {title}
        </h3>
        {subtitle && (
          <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
        )}
        <Price amount={price} currencyCode={currencyCode} locale={locale} />
        {wholesaleFromAmount !== undefined && wholesaleFromAmount < price && (
          <p className="text-xs font-medium text-wholesale tabular-nums">
            {wholesaleFromQuantity === undefined
              ? "Atacado: "
              : `Atacado a partir de ${wholesaleFromQuantity} ${
                  wholesaleFromQuantity === 1 ? "caixa" : "caixas"
                }: `}
            <span className="font-heading">
              {formatMoney(wholesaleFromAmount, currencyCode, locale)}
            </span>
          </p>
        )}
      </div>
    </a>
  )
}

export { ProductCard }
