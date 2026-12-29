import type { CatalogPage } from "./catalog-page"
import Pagination from "./pagination"
import ProductGrid from "./product-grid"

export default function CatalogView({
  title,
  description,
  basePath,
  catalog,
}: {
  title: string
  description?: string | null
  basePath: string
  catalog: CatalogPage
}) {
  return (
    <div className="content-container flex flex-col gap-6 py-6 sm:py-10">
      <header className="flex flex-col gap-2">
        <h1 className="font-heading text-2xl font-extrabold text-foreground sm:text-4xl">
          {title}
        </h1>
        {description && (
          <p className="max-w-2xl text-sm text-muted-foreground sm:text-base">
            {description}
          </p>
        )}
      </header>
      {catalog.items.length > 0 ? (
        <ProductGrid items={catalog.items} />
      ) : (
        <p className="py-10 text-center text-sm text-muted-foreground">
          Nenhum produto por aqui ainda.
        </p>
      )}
      <Pagination
        basePath={basePath}
        page={catalog.page}
        totalPages={catalog.totalPages}
      />
    </div>
  )
}
