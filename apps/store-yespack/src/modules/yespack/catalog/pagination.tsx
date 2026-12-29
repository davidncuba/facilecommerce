import Link from "next/link"

import { Button } from "@facilecommerce/ui/components/button"
import { catalogHref, type CatalogFilters } from "@lib/yespack/search/params"

/**
 * Anterior/próxima com `?page=`, mantendo a busca, os filtros e a ordem; com
 * uma página só, não aparece.
 */
export default function Pagination({
  basePath,
  filters,
  totalPages,
}: {
  basePath: string
  filters: CatalogFilters
  totalPages: number
}) {
  const { page } = filters

  if (totalPages <= 1) {
    return null
  }

  const href = (target: number) =>
    catalogHref(basePath, filters, { page: target })

  return (
    <nav
      aria-label="Paginação"
      className="flex items-center justify-between gap-3"
    >
      {page > 1 ? (
        <Button asChild variant="outline" size="sm">
          <Link href={href(page - 1)} rel="prev">
            Anterior
          </Link>
        </Button>
      ) : (
        <span />
      )}
      <span className="text-sm text-muted-foreground tabular-nums">
        Página {page} de {totalPages}
      </span>
      {page < totalPages ? (
        <Button asChild variant="outline" size="sm">
          <Link href={href(page + 1)} rel="next">
            Próxima
          </Link>
        </Button>
      ) : (
        <span />
      )}
    </nav>
  )
}
