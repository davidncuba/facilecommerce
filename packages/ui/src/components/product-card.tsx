"use client"

import * as React from "react"
import { Badge } from "@facilecommerce/ui/components/badge"
import { Price } from "@facilecommerce/ui/components/price"
import { labelsFor } from "@facilecommerce/ui/lib/labels"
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
  soldOut,
  linkComponent: Link = "a",
  imageComponent: Image = "img",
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
  soldOut?: boolean
  /** Recebe `href`, `className`, `data-slot` e os filhos. */
  linkComponent?: React.ElementType
  /** Recebe `src`, `alt`, `loading`, `className` e `onError` (repassar). */
  imageComponent?: React.ElementType
  className?: string
}) {
  const labels = labelsFor(locale)
  // guarda a url que falhou: uma url nova volta a ser tentada
  const [failedUrl, setFailedUrl] = React.useState<string | null>(null)

  return (
    <Link
      data-slot="product-card"
      href={href}
      className={cn(
        "group flex min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-card text-card-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        className
      )}
    >
      {imageUrl && imageUrl !== failedUrl ? (
        <Image
          src={imageUrl}
          alt={imageAlt}
          loading="lazy"
          onError={() => setFailedUrl(imageUrl)}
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
        {soldOut && <Badge variant="secondary">{labels.soldOut}</Badge>}
        {!soldOut &&
          wholesaleFromAmount !== undefined &&
          wholesaleFromAmount < price && (
            <p className="text-xs font-medium text-wholesale tabular-nums">
              {wholesaleFromQuantity === undefined
                ? labels.wholesale
                : labels.wholesaleFrom(wholesaleFromQuantity)}
              <span className="font-heading">
                {formatMoney(wholesaleFromAmount, currencyCode, locale)}
              </span>
            </p>
          )}
      </div>
    </Link>
  )
}

export { ProductCard }
