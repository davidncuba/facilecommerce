import Link from "next/link"
import { CheckIcon } from "lucide-react"

import { cn } from "@facilecommerce/ui/lib/utils"
import { catalogHref, type CatalogFilters } from "@lib/yespack/search/params"
import {
  FACET_FIELDS,
  PARAM_OF,
  type FacetField,
  type FacetGroups,
  type FacetOption,
} from "@lib/yespack/search/query"

export const FACET_TITLES: Record<FacetField, string> = {
  category_ids: "Categoria",
  size: "Medida",
  material: "Material",
  color: "Cor",
  window_type: "Visor",
}

/** O link que marca ou desmarca um valor no grupo. */
export function toggleHref(
  basePath: string,
  filters: CatalogFilters,
  field: FacetField,
  value: string
): string {
  const param = PARAM_OF[field]
  const current = filters[param]
  const next = current.includes(value)
    ? current.filter((chosen) => chosen !== value)
    : [...current, value]

  return catalogHref(basePath, filters, { [param]: next })
}

function OptionLink({
  href,
  option,
}: {
  href: string
  option: FacetOption
}) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={option.selected ? "true" : undefined}
      className="group flex min-h-10 items-center gap-3 rounded-md px-1 text-sm text-foreground transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <span
        aria-hidden
        className={cn(
          "flex size-4 shrink-0 items-center justify-center rounded-sm border border-input",
          option.selected && "border-primary bg-primary text-primary-foreground"
        )}
      >
        {option.selected && <CheckIcon className="size-3.5" />}
      </span>
      <span className="min-w-0 flex-1">
        {option.label}{" "}
        <span className="text-muted-foreground tabular-nums">
          ({option.count})
        </span>
      </span>
    </Link>
  )
}

/**
 * Os grupos de filtro como links (funcionam sem JS): coluna do desktop e
 * conteúdo do painel do celular. Grupo sem valores não aparece.
 */
export default function FiltersPanel({
  basePath,
  filters,
  groups,
  hideCategory = false,
  idPrefix = "filtro",
}: {
  basePath: string
  filters: CatalogFilters
  groups: FacetGroups
  hideCategory?: boolean
  /** Prefixo dos ids dos títulos: o painel aparece no desktop e no celular. */
  idPrefix?: string
}) {
  const fields = FACET_FIELDS.filter(
    (field) =>
      groups[field].length > 0 && !(hideCategory && field === "category_ids")
  )

  return (
    <div className="flex flex-col gap-6">
      {fields.map((field) => {
        const titleId = `${idPrefix}-${field}`

        return (
          <div key={field} role="group" aria-labelledby={titleId}>
            <h2
              id={titleId}
              className="mb-2 font-heading text-sm font-bold text-foreground"
            >
              {FACET_TITLES[field]}
            </h2>
            <ul className="flex flex-col">
              {groups[field].map((option) => (
                <li key={option.value}>
                  <OptionLink
                    href={toggleHref(basePath, filters, field, option.value)}
                    option={option}
                  />
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </div>
  )
}
