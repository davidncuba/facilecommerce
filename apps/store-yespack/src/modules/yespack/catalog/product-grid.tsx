import { cn } from "@facilecommerce/ui/lib/utils"

import CatalogCard from "./catalog-card"
import type { ProductCardData } from "./product-card-data"

export default function ProductGrid({
  items,
  className,
}: {
  items: ProductCardData[]
  className?: string
}) {
  return (
    <ul
      className={cn(
        "grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4",
        className
      )}
    >
      {items.map((item) => (
        <li key={item.href} className="flex">
          <CatalogCard item={item} className="w-full" />
        </li>
      ))}
    </ul>
  )
}
