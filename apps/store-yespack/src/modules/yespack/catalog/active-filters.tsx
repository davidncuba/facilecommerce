import Link from "next/link"
import { XIcon } from "lucide-react"

import { Badge } from "@facilecommerce/ui/components/badge"
import { Button } from "@facilecommerce/ui/components/button"
import {
  activeFilterCount,
  catalogHref,
  NO_FILTERS,
  type CatalogFilters,
} from "@lib/yespack/search/params"
import { FACET_FIELDS, type FacetGroups } from "@lib/yespack/search/query"

import { toggleHref } from "./filters-panel"

/** Volta ao `basePath` sem filtros, mantendo a busca e a ordem. */
export const clearFiltersHref = (basePath: string, filters: CatalogFilters) =>
  catalogHref(basePath, filters, NO_FILTERS)

/** Os valores escolhidos como chips removíveis, com "Limpar filtros". */
export default function ActiveFilters({
  basePath,
  filters,
  groups,
}: {
  basePath: string
  filters: CatalogFilters
  groups: FacetGroups
}) {
  if (activeFilterCount(filters) === 0) {
    return null
  }

  const chips = FACET_FIELDS.flatMap((field) =>
    groups[field]
      .filter((option) => option.selected)
      .map((option) => ({ field, option }))
  )

  return (
    <div className="flex flex-wrap items-center gap-2">
      <ul aria-label="Filtros escolhidos" className="contents">
        {chips.map(({ field, option }) => (
          <li key={`${field}:${option.value}`}>
            <Badge variant="outline" className="h-8 gap-1 pr-1 text-sm">
              {option.label}
              <Link
                href={toggleHref(basePath, filters, field, option.value)}
                scroll={false}
                aria-label={`Remover filtro ${option.label}`}
                className="flex size-6 items-center justify-center rounded-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <XIcon className="size-4" aria-hidden />
              </Link>
            </Badge>
          </li>
        ))}
      </ul>
      <Button asChild variant="link" size="sm">
        <Link href={clearFiltersHref(basePath, filters)} scroll={false}>
          Limpar filtros
        </Link>
      </Button>
    </div>
  )
}
