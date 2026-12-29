import "server-only"

import { sdk } from "@lib/config"
import { CATALOG_REVALIDATE_SECONDS } from "@lib/yespack/cache"

import type { CatalogFilters } from "./params"
import {
  buildSearchQueries,
  FACET_FIELDS,
  type AttributeKind,
  type AttributeLabels,
  type CatalogLists,
  type FacetField,
  type FacetValue,
  type SearchFacets,
  type SearchScope,
} from "./query"

/**
 * Uma resposta de `POST /store/search`, conferida no backend local:
 * `facets` só vem quando a consulta pede facets, e `metadata.count` é o total
 * sem paginação (também com `take: 0`).
 */
type StoreSearchResult = {
  hits: { id: string; document?: Record<string, unknown> }[]
  facets?: Partial<
    Record<FacetField, { type: "value"; values: FacetValue[] }>
  >
  metadata: {
    skip?: number
    take?: number
    count: number
    query?: string
    processing_time_ms?: number
  }
}

type StoreSearchResponse = { results: StoreSearchResult[] }

export type CatalogSearch =
  | { ok: true; ids: string[]; total: number; facets: SearchFacets }
  | { ok: false }

/**
 * O escopo da busca como a página o leu: `null` numa lista é leitura que
 * falhou. Lista vazia não substitui a real, senão os filtros escolhidos
 * sumiriam e o catálogo inteiro passaria por filtrado.
 */
export type SearchCatalogScope = Omit<SearchScope, "categories" | "labels"> & {
  categories: CatalogLists["categories"] | null
  labels: AttributeLabels | null
}

/**
 * Uma página do catálogo pelo índice de busca: ids na ordem pedida, total e
 * as contagens de cada grupo. Tudo numa chamada só. Sem as listas reais,
 * `{ ok: false }`.
 */
export async function searchCatalog(
  f: CatalogFilters,
  { categories, labels, ...scope }: SearchCatalogScope
): Promise<CatalogSearch> {
  if (!categories || !labels) {
    console.error("Busca do catálogo sem as listas de categorias ou Atributos.")

    return { ok: false }
  }

  const queries = buildSearchQueries(f, { ...scope, categories, labels })

  try {
    const { results } = await sdk.client.fetch<StoreSearchResponse>(
      "/store/search",
      {
        method: "POST",
        body: { queries },
        next: { revalidate: CATALOG_REVALIDATE_SECONDS, tags: ["search"] },
        cache: "force-cache",
      }
    )

    const [main, ...counts] = results ?? []
    if (!main || counts.length !== queries.length - 1) {
      throw new Error(
        `A busca devolveu ${results?.length ?? 0} resultados para ${queries.length} consultas.`
      )
    }

    // Cada grupo com escolha tem a sua contagem; os outros vêm da principal.
    const sources = [main, ...counts]
    const facets = Object.fromEntries(
      FACET_FIELDS.map((field) => [
        field,
        sources.find((result) => result.facets?.[field])?.facets?.[field]
          ?.values ?? [],
      ])
    ) as SearchFacets

    return {
      ok: true,
      ids: main.hits.map((hit) => hit.id),
      total: main.metadata.count,
      facets,
    }
  } catch (error) {
    console.error("Falha na busca do catálogo.", error)

    return { ok: false }
  }
}

type ApiAttributeValue = { kind: AttributeKind; slug: string; label: string }

/**
 * Rótulos dos Atributos ativos; `null` quando a leitura falha, para a busca
 * virar indisponível em vez de ignorar os filtros.
 */
export async function getAttributeLabels(): Promise<AttributeLabels | null> {
  const labels: AttributeLabels = { material: {}, color: {}, window_type: {} }

  try {
    const { attribute_values } = await sdk.client.fetch<{
      attribute_values: ApiAttributeValue[]
    }>("/store/attribute-values", {
      method: "GET",
      next: {
        revalidate: CATALOG_REVALIDATE_SECONDS,
        tags: ["attribute-values"],
      },
      cache: "force-cache",
    })

    for (const { kind, slug, label } of attribute_values) {
      if (Object.hasOwn(labels, kind)) {
        labels[kind][slug] = label
      }
    }
  } catch (error) {
    console.error("Falha ao ler os Atributos da loja.", error)

    return null
  }

  return labels
}
