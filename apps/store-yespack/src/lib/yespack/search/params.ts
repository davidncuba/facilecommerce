import { parsePage } from "@modules/yespack/catalog/page-number"

import { SIZE_KEY } from "./size"

export const CATALOG_ORDERS = [
  "relevancia",
  "menor-preco",
  "maior-preco",
  "novidades",
] as const

export type CatalogOrder = (typeof CATALOG_ORDERS)[number]

export type CatalogFilters = {
  q: string | null
  categoria: string[]
  medida: string[]
  material: string[]
  cor: string[]
  visor: string[]
  ordem: CatalogOrder
  page: number
}

/** Os grupos de filtro, na ordem dos parâmetros da URL. */
export const FILTER_PARAMS = [
  "categoria",
  "medida",
  "material",
  "cor",
  "visor",
] as const

export type FilterParam = (typeof FILTER_PARAMS)[number]

type SearchParams = Record<string, string | string[] | undefined>

const MAX_VALUES = 20
/** O mesmo teto do campo de busca do cabeçalho, para quem monta a URL à mão. */
const MAX_QUERY_LENGTH = 100

/**
 * Slug de categoria ou de Atributo: 1 a 64 caracteres, sem espaço, barra nem
 * controle. Os slugs de Atributo podem ter colchetes (`branca-[ficticio]`);
 * o que não existe nas listas reais cai depois, na montagem da consulta.
 */
const SLUG = /^[^\s/\p{Cc}]{1,64}$/u
/** A medida é uma chave calculada: só o formato `LxWxH`. */
const isSizeKey = (value: string) =>
  /^[a-z0-9.-]{1,64}$/.test(value) && SIZE_KEY.test(value)

const first = (raw: string | string[] | undefined) =>
  Array.isArray(raw) ? raw[0] : raw

const list = (
  raw: string | string[] | undefined,
  valid: (value: string) => boolean
): string[] => {
  const values = raw === undefined ? [] : Array.isArray(raw) ? raw : [raw]

  return [...new Set(values.filter(valid))].slice(0, MAX_VALUES)
}

const isSlug = (value: string) => SLUG.test(value)

/** A ordem sem escolha: relevância quando há busca, novidades sem ela. */
export const defaultOrder = (q: string | null): CatalogOrder =>
  q ? "relevancia" : "novidades"

const isOrder = (value: string | undefined): value is CatalogOrder =>
  (CATALOG_ORDERS as readonly (string | undefined)[]).includes(value)

/** Lê a URL do catálogo; o que não vale é descartado, nunca é erro. */
export function parseCatalogParams(sp: SearchParams): CatalogFilters {
  const q = first(sp.q)?.trim().slice(0, MAX_QUERY_LENGTH) || null
  const ordem = first(sp.ordem)

  return {
    q,
    categoria: list(sp.categoria, isSlug),
    medida: list(sp.medida, isSizeKey),
    material: list(sp.material, isSlug),
    cor: list(sp.cor, isSlug),
    visor: list(sp.visor, isSlug),
    ordem: isOrder(ordem) ? ordem : defaultOrder(q),
    page: parsePage(sp.page),
  }
}

/**
 * Link do catálogo com `change` aplicado. Parâmetros na ordem fixa, sem os
 * vazios nem os padrões. Qualquer mudança que não seja só de página volta
 * para a página 1; uma busca nova leva a ordem padrão junto, se ela era a
 * padrão.
 */
export function catalogHref(
  basePath: string,
  filters: CatalogFilters,
  change: Partial<CatalogFilters>
): string {
  const next: CatalogFilters = { ...filters, ...change }

  if (Object.keys(change).some((key) => key !== "page") && !("page" in change)) {
    next.page = 1
  }
  if (
    "q" in change &&
    !("ordem" in change) &&
    filters.ordem === defaultOrder(filters.q)
  ) {
    next.ordem = defaultOrder(next.q)
  }

  const params = new URLSearchParams()

  if (next.q) {
    params.append("q", next.q)
  }
  for (const param of FILTER_PARAMS) {
    for (const value of next[param]) {
      params.append(param, value)
    }
  }
  if (next.ordem !== defaultOrder(next.q)) {
    params.append("ordem", next.ordem)
  }
  if (next.page > 1) {
    params.append("page", String(next.page))
  }

  const query = params.toString()

  return query ? `${basePath}?${query}` : basePath
}

/** A mudança que tira todos os filtros (a busca e a ordem ficam). */
export const NO_FILTERS: Pick<CatalogFilters, FilterParam> = {
  categoria: [],
  medida: [],
  material: [],
  cor: [],
  visor: [],
}

/** Quantos valores estão escolhidos nos grupos de filtro. */
export function activeFilterCount(f: CatalogFilters): number {
  return FILTER_PARAMS.reduce((total, param) => total + f[param].length, 0)
}
