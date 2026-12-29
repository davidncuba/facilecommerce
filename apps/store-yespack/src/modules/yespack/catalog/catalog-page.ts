import "server-only"

import { listCategories } from "@lib/data/categories"
import { listProducts } from "@lib/data/products"
import { getAttributeLabels, searchCatalog } from "@lib/yespack/search/client"
import type { CatalogFilters } from "@lib/yespack/search/params"
import {
  facetOptions,
  knownFilters,
  type CatalogLists,
  type FacetGroups,
} from "@lib/yespack/search/query"
import { STORE_COUNTRY } from "@lib/yespack/region-constants"
import { HttpTypes } from "@medusajs/types"

import { CARD_PRODUCT_FIELDS, loadCardData } from "./load-card-data"
import { PAGE_SIZE } from "./page-number"
import type { ProductCardData } from "./product-card-data"

// Sem `server-only`, para a camada de busca e os componentes de cliente.
export { PAGE_SIZE, parsePage } from "./page-number"

export type CatalogPage = {
  items: ProductCardData[]
  page: number
  totalPages: number
}

/**
 * Uma página do catálogo pela busca (com contagens e os filtros que valem) ou,
 * com a busca fora do ar, a grade da 2b sem filtros.
 */
export type FilteredCatalog =
  | {
      kind: "search"
      catalog: CatalogPage
      total: number
      facets: FacetGroups
      /** Os filtros da URL só com os valores das listas reais. */
      filters: CatalogFilters
    }
  | { kind: "fallback"; catalog: CatalogPage }

/**
 * Teto da página pedida ao índice: além dele o `skip` passaria do inteiro
 * seguro e a busca recusaria. Uma página além do total continua indo para o
 * 404 da página, que compara com a página pedida.
 */
const MAX_SEARCH_PAGE = 10_000

const totalPages = (count: number) => Math.max(1, Math.ceil(count / PAGE_SIZE))

/** Uma página da grade, já com faixas e medidas dos cards. */
export async function loadCatalogPage(
  page: number,
  filters: Pick<HttpTypes.StoreProductListParams, "category_id"> = {}
): Promise<CatalogPage> {
  const {
    response: { products, count },
  } = await listProducts({
    pageParam: page,
    countryCode: STORE_COUNTRY,
    queryParams: { ...filters, limit: PAGE_SIZE, fields: CARD_PRODUCT_FIELDS },
  })

  return {
    items: await loadCardData(products),
    page,
    totalPages: totalPages(count),
  }
}

/**
 * Nome de cada categoria pelo slug, como o índice guarda. `null` na falha: um
 * mapa vazio faria os filtros sumirem e o catálogo passar por filtrado.
 */
async function loadCategoryNames(): Promise<CatalogLists["categories"] | null> {
  try {
    const categories = await listCategories({ fields: "id,name,handle" })

    return Object.fromEntries(
      categories.map((category) => [category.handle, category.name])
    )
  } catch (error) {
    console.error("Falha ao ler as categorias para a busca.", error)

    return null
  }
}

/** Os cards dos ids do índice, na ordem dele. */
async function loadCardsInOrder(ids: string[]): Promise<ProductCardData[]> {
  if (ids.length === 0) {
    return []
  }

  const {
    response: { products },
  } = await listProducts({
    countryCode: STORE_COUNTRY,
    queryParams: { id: ids, limit: ids.length, fields: CARD_PRODUCT_FIELDS },
  })
  const position = new Map(ids.map((id, index) => [id, index]))
  const ordered = products
    .filter((product) => position.has(product.id))
    .sort((a, b) => position.get(a.id)! - position.get(b.id)!)

  return loadCardData(ordered)
}

/**
 * O catálogo de `/produtos` e `/categoria/[slug]` pelo índice de busca. Na
 * categoria, só os produtos ligados direto a ela (como na 2b) e sem o filtro
 * de categoria da URL.
 */
export async function loadFilteredCatalog(
  f: CatalogFilters,
  scope: { categoryName?: string; categoryId?: string }
): Promise<FilteredCatalog> {
  const [categories, labels] = await Promise.all([
    loadCategoryNames(),
    getAttributeLabels(),
  ])
  const requested = scope.categoryName ? { ...f, categoria: [] } : f
  const filters =
    categories && labels
      ? knownFilters(requested, { categories, labels })
      : requested

  const search = await searchCatalog(
    { ...filters, page: Math.min(filters.page, MAX_SEARCH_PAGE) },
    {
      categories,
      labels,
      ...(scope.categoryName ? { categoryName: scope.categoryName } : {}),
    }
  )

  if (!search.ok || !categories || !labels) {
    return {
      kind: "fallback",
      catalog: await loadCatalogPage(
        f.page,
        scope.categoryId ? { category_id: [scope.categoryId] } : {}
      ),
    }
  }

  return {
    kind: "search",
    catalog: {
      items: await loadCardsInOrder(search.ids),
      page: filters.page,
      totalPages: totalPages(search.total),
    },
    total: search.total,
    facets: facetOptions(search.facets, filters, { categories, labels }),
    filters,
  }
}
