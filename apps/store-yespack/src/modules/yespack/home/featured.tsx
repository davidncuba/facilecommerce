import type { ProductCardData } from "../catalog/product-card-data"
import ProductGrid from "../catalog/product-grid"

/** Coleção `destaque`, trocada pelo admin. Sem produtos, o bloco some. */
export default function FeaturedSection({
  title,
  items,
}: {
  title: string
  items: ProductCardData[]
}) {
  if (items.length === 0) {
    return null
  }

  return (
    <section aria-labelledby="home-featured" className="flex flex-col gap-4">
      <h2
        id="home-featured"
        className="font-heading text-2xl font-extrabold text-foreground sm:text-4xl"
      >
        {title}
      </h2>
      <ProductGrid items={items} />
    </section>
  )
}
