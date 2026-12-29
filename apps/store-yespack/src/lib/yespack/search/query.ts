import { PAGE_SIZE } from "@modules/yespack/catalog/page-number"
import { STORE_LOCALE } from "@lib/yespack/region-constants"

import {
  defaultOrder,
  type CatalogFilters,
  type CatalogOrder,
  type FilterParam,
} from "./params"
import { sizeLabel, sizeVolume } from "./size"

/** Os campos do índice `product` que viram filtro, na ordem da tela. */
export const FACET_FIELDS = [
  "category_ids",
  "size",
  "material",
  "color",
  "window_type",
] as const

export type FacetField = (typeof FACET_FIELDS)[number]

export type AttributeKind = "material" | "color" | "window_type"

/** Rótulo de cada Atributo ativo, por tipo e slug. */
export type AttributeLabels = Record<AttributeKind, Record<string, string>>

/** As listas reais da loja: só os valores delas filtram e aparecem. */
export type CatalogLists = {
  /**
   * Id e nome de cada categoria da loja, pelo slug. O índice filtra e conta
   * pelo id: duas categorias de mesmo nome não se misturam. Só a lista lida de
   * fato: leitura que falhou não vira mapa vazio.
   */
  categories: Record<string, { id: string; name: string }>
  labels: AttributeLabels
}

export type SearchScope = CatalogLists & {
  /** A categoria fixa da página `/categoria/[slug]`, pelo id. */
  categoryId?: string
}

type FilterValue = string | number | boolean | null
type FieldFilter = { $in: FilterValue[] }

export type SearchFilters = {
  q?: string
  $and?: Record<string, FieldFilter>[]
} & Partial<Record<FacetField, FieldFilter>>

/** O corpo de uma consulta de `POST /store/search` que esta loja usa. */
export type StoreSearchQuery = {
  entity: "product"
  fields: string[]
  filters?: SearchFilters
  pagination?: {
    skip?: number
    take?: number
    order?: Record<string, "ASC" | "DESC">
  }
  search_options?: {
    facets?: { field: FacetField; limit: number }[]
    typo_tolerance?: boolean
  }
}

export type FacetValue = { value: string; count: number }
export type SearchFacets = Record<FacetField, FacetValue[]>

export type FacetOption = {
  value: string
  label: string
  count: number
  selected: boolean
}

/** Folga sobre o padrão do provider (10): um grupo mostra todos os valores. */
const FACET_LIMIT = 100

/** O parâmetro da URL de cada grupo. */
export const PARAM_OF: Record<FacetField, FilterParam> = {
  category_ids: "categoria",
  size: "medida",
  material: "material",
  color: "cor",
  window_type: "visor",
}

const ORDER: Record<CatalogOrder, Record<string, "ASC" | "DESC"> | undefined> =
  {
    relevancia: undefined,
    "menor-preco": { min_price_brl: "ASC" },
    "maior-preco": { max_price_brl: "DESC" },
    novidades: { created_at: "DESC" },
  }

/** Valores da URL que existem nas listas reais, já como o índice os guarda. */
function indexValues(
  field: FacetField,
  f: CatalogFilters,
  lists: CatalogLists
): string[] {
  const chosen = f[PARAM_OF[field]]

  switch (field) {
    case "category_ids":
      return chosen.flatMap((slug) =>
        Object.hasOwn(lists.categories, slug) ? [lists.categories[slug].id] : []
      )
    case "size":
      return chosen
    default:
      return chosen.filter((slug) => Object.hasOwn(lists.labels[field], slug))
  }
}

const facetsOf = (fields: readonly FacetField[]) =>
  fields.map((field) => ({ field, limit: FACET_LIMIT }))

/**
 * A consulta principal (hits, total e facets dos grupos sem escolha) e uma
 * contagem por grupo com escolha, sem o filtro do próprio grupo: o provider
 * postgres não tem facets disjuntivos.
 */
export function buildSearchQueries(
  f: CatalogFilters,
  scope: SearchScope
): StoreSearchQuery[] {
  const chosen = FACET_FIELDS.map((field) => ({
    field,
    values: indexValues(field, f, scope),
  })).filter(({ values }) => values.length > 0)

  const filtersWithout = (skip?: FacetField): SearchFilters => {
    const filters: SearchFilters = {}

    if (f.q) {
      filters.q = f.q
    }
    if (scope.categoryId) {
      filters.$and = [{ category_ids: { $in: [scope.categoryId] } }]
    }
    for (const { field, values } of chosen) {
      if (field !== skip) {
        filters[field] = { $in: values }
      }
    }

    return filters
  }

  const searchOptions = (fields: readonly FacetField[]) => ({
    facets: facetsOf(fields),
    ...(f.q ? { typo_tolerance: true } : {}),
  })

  const chosenFields = new Set(chosen.map(({ field }) => field))
  const order = ORDER[f.ordem]
  const main: StoreSearchQuery = {
    entity: "product",
    fields: ["id"],
    filters: filtersWithout(),
    pagination: {
      skip: (f.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      ...(order ? { order } : {}),
    },
    search_options: searchOptions(
      FACET_FIELDS.filter((field) => !chosenFields.has(field))
    ),
  }

  return [
    main,
    ...chosen.map(
      ({ field }): StoreSearchQuery => ({
        entity: "product",
        fields: ["id"],
        filters: filtersWithout(field),
        pagination: { take: 0 },
        search_options: searchOptions([field]),
      })
    ),
  ]
}

/** As opções de cada grupo, como `facetOptions` as monta. */
export type FacetGroups = Record<FacetField, FacetOption[]>

/**
 * Os filtros da URL só com valores das listas reais, os mesmos que a consulta
 * usa: assim links, contagens e chips não levam `?cor=roxa` adiante. A medida
 * já chega no formato certo. Relevância sem busca vira a ordem padrão.
 */
export function knownFilters(
  f: CatalogFilters,
  lists: CatalogLists
): CatalogFilters {
  const known = (map: Record<string, unknown>) => (value: string) =>
    Object.hasOwn(map, value)

  return {
    ...f,
    categoria: f.categoria.filter(known(lists.categories)),
    material: f.material.filter(known(lists.labels.material)),
    cor: f.cor.filter(known(lists.labels.color)),
    visor: f.visor.filter(known(lists.labels.window_type)),
    ordem: f.ordem === "relevancia" && !f.q ? defaultOrder(f.q) : f.ordem,
  }
}

const byLabel = (a: FacetOption, b: FacetOption) =>
  a.label.localeCompare(b.label, STORE_LOCALE)

const bySize = (a: FacetOption, b: FacetOption) =>
  sizeVolume(a.value) - sizeVolume(b.value) || a.value.localeCompare(b.value)

/**
 * As opções de cada grupo para a tela: valor da URL, rótulo, contagem e se
 * está escolhida. Some o que tem zero e não está escolhido, e o que não está
 * nas listas reais (o mesmo que a consulta ignora).
 */
export function facetOptions(
  facets: SearchFacets,
  filters: CatalogFilters,
  lists: CatalogLists
): FacetGroups {
  const categoryById = new Map(
    Object.entries(lists.categories).map(([slug, { id, name }]) => [
      id,
      { value: slug, label: name },
    ])
  )

  /** Valor do índice → valor e rótulo da URL; `null` fora das listas. */
  const describe = (
    field: FacetField,
    indexValue: string
  ): { value: string; label: string } | null => {
    switch (field) {
      case "category_ids":
        return categoryById.get(indexValue) ?? null
      case "size":
        return { value: indexValue, label: sizeLabel(indexValue) }
      default: {
        const labels = lists.labels[field]

        return Object.hasOwn(labels, indexValue)
          ? { value: indexValue, label: labels[indexValue] }
          : null
      }
    }
  }

  const toIndexValue = (field: FacetField, value: string) =>
    field === "category_ids" ? lists.categories[value]?.id : value

  const options = (field: FacetField): FacetOption[] => {
    const selected = new Set(filters[PARAM_OF[field]])
    const counts = new Map(
      (facets[field] ?? []).map(({ value, count }) => [value, count])
    )
    for (const value of selected) {
      const indexValue = toIndexValue(field, value)

      if (indexValue !== undefined && !counts.has(indexValue)) {
        counts.set(indexValue, 0)
      }
    }

    return [...counts]
      .flatMap(([indexValue, count]) => {
        const described = describe(field, indexValue)

        if (!described) {
          return []
        }

        const isSelected = selected.has(described.value)

        return count > 0 || isSelected
          ? [{ ...described, count, selected: isSelected }]
          : []
      })
      .sort(field === "size" ? bySize : byLabel)
  }

  return Object.fromEntries(
    FACET_FIELDS.map((field) => [field, options(field)])
  ) as FacetGroups
}
