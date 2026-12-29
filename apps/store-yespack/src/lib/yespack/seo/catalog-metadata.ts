import type { Metadata } from "next"

import {
  activeFilterCount,
  defaultOrder,
  type CatalogFilters,
} from "@lib/yespack/search/params"

/**
 * Canonical e indexação de uma página de catálogo. Com busca, filtro ou ordem
 * escolhida, a página sai do índice (os links continuam valendo) e aponta para
 * a lista sem parâmetros; a paginação sozinha é indexável com o próprio
 * canonical.
 */
export function catalogIndexing(
  basePath: string,
  filters: CatalogFilters
): Pick<Metadata, "alternates" | "robots"> {
  const narrowed =
    Boolean(filters.q) ||
    activeFilterCount(filters) > 0 ||
    filters.ordem !== defaultOrder(filters.q)

  if (narrowed) {
    return {
      alternates: { canonical: basePath },
      robots: { index: false, follow: true },
    }
  }

  return {
    alternates: {
      canonical:
        filters.page > 1 ? `${basePath}?page=${filters.page}` : basePath,
    },
  }
}
