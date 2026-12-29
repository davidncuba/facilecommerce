import Link from "next/link"

import { Alert, AlertTitle } from "@facilecommerce/ui/components/alert"
import { Button } from "@facilecommerce/ui/components/button"
import {
  activeFilterCount,
  parseCatalogParams,
} from "@lib/yespack/search/params"

import ActiveFilters, { clearFiltersHref } from "./active-filters"
import type { CatalogPage, FilteredCatalog } from "./catalog-page"
import FiltersPanel from "./filters-panel"
import FiltersSheet from "./filters-sheet"
import Pagination from "./pagination"
import ProductGrid from "./product-grid"
import SortSelect from "./sort-select"

type SearchResult = Extract<FilteredCatalog, { kind: "search" }>

const productCount = (total: number) =>
  `${total} ${total === 1 ? "produto" : "produtos"}`

/** A grade da 2b, sem filtros, quando a busca está fora do ar. */
function FallbackCatalog({
  basePath,
  catalog,
}: {
  basePath: string
  catalog: CatalogPage
}) {
  return (
    <>
      <Alert>
        <AlertTitle>A busca está indisponível agora</AlertTitle>
      </Alert>
      {catalog.items.length > 0 ? (
        <ProductGrid items={catalog.items} />
      ) : (
        <p className="py-10 text-center text-sm text-muted-foreground">
          Nenhum produto por aqui ainda.
        </p>
      )}
      <Pagination
        basePath={basePath}
        filters={{ ...parseCatalogParams({}), page: catalog.page }}
        totalPages={catalog.totalPages}
      />
    </>
  )
}

function NoResults({
  basePath,
  result,
}: {
  basePath: string
  result: SearchResult
}) {
  return (
    <div
      role="status"
      className="flex flex-col items-center gap-4 rounded-lg border border-border px-4 py-10 text-center"
    >
      <p className="font-heading text-lg font-bold text-foreground">
        Nenhum produto encontrado
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        {activeFilterCount(result.filters) > 0 && (
          <Button asChild variant="outline">
            <Link href={clearFiltersHref(basePath, result.filters)}>
              Limpar filtros
            </Link>
          </Button>
        )}
        <Button asChild>
          <Link href="/produtos">Ver todos os produtos</Link>
        </Button>
      </div>
    </div>
  )
}

function SearchCatalog({
  basePath,
  result,
  hideCategory,
}: {
  basePath: string
  result: SearchResult
  hideCategory: boolean
}) {
  const { catalog, filters, facets, total } = result
  const panel = (idPrefix: string) => (
    <FiltersPanel
      basePath={basePath}
      filters={filters}
      groups={facets}
      hideCategory={hideCategory}
      idPrefix={idPrefix}
    />
  )

  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-8">
      <aside aria-label="Filtros" className="hidden lg:block">
        {panel("filtro")}
      </aside>
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground tabular-nums">
            {productCount(total)}
          </p>
          <div className="flex items-center gap-2">
            <div className="lg:hidden">
              <FiltersSheet chosen={activeFilterCount(filters)} total={total}>
                {panel("filtro-celular")}
              </FiltersSheet>
            </div>
            <SortSelect basePath={basePath} filters={filters} />
          </div>
        </div>
        <ActiveFilters basePath={basePath} filters={filters} groups={facets} />
        {catalog.items.length > 0 ? (
          <ProductGrid
            items={catalog.items}
            className="sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4"
          />
        ) : (
          <NoResults basePath={basePath} result={result} />
        )}
        <Pagination
          basePath={basePath}
          filters={filters}
          totalPages={catalog.totalPages}
        />
      </div>
    </div>
  )
}

export default function CatalogView({
  title,
  description,
  basePath,
  result,
  hideCategory = false,
}: {
  title: string
  description?: string | null
  basePath: string
  result: FilteredCatalog
  /** Na página da categoria, sem o grupo Categoria. */
  hideCategory?: boolean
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
      {result.kind === "search" ? (
        <SearchCatalog
          basePath={basePath}
          result={result}
          hideCategory={hideCategory}
        />
      ) : (
        <FallbackCatalog basePath={basePath} catalog={result.catalog} />
      )}
    </div>
  )
}
