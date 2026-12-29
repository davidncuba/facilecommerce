import "server-only"

import { listCategories } from "@lib/data/categories"
import { getCollectionByHandle } from "@lib/data/collections"
import { listProducts } from "@lib/data/products"
import { STORE_COUNTRY } from "@lib/yespack/region-constants"
import {
  getStoreTiers,
  getVariantTiers,
  type StoreTier,
} from "@lib/yespack/wholesale"
import { HttpTypes } from "@medusajs/types"

import { CARD_PRODUCT_FIELDS, loadCardData } from "../catalog/load-card-data"
import { basePrice, type ProductCardData } from "../catalog/product-card-data"
import type { HomeCategory } from "./categories"
import type { SavingsExample } from "./wholesale-block"

const FEATURED_HANDLE = "destaque"
const FEATURED_LIMIT = 12

export type HomeData = {
  featured: { title: string; items: ProductCardData[] } | null
  categories: HomeCategory[]
  tiers: StoreTier[]
  example: SavingsExample | null
}

const products = async (
  queryParams: HttpTypes.StoreProductListParams
): Promise<HttpTypes.StoreProduct[]> =>
  (
    await listProducts({
      countryCode: STORE_COUNTRY,
      queryParams: { ...queryParams, fields: CARD_PRODUCT_FIELDS },
    })
  ).response.products

async function loadFeatured(limit = FEATURED_LIMIT) {
  const collection = await getCollectionByHandle(FEATURED_HANDLE)

  if (!collection) {
    return { collection: null, products: [] }
  }

  return {
    collection,
    products: await products({
      collection_id: [collection.id],
      limit,
    }),
  }
}

/**
 * Exemplo de economia: preço base contra o preço da primeira faixa, na
 * quantidade mínima dessa faixa, para a primeira variante do produto.
 */
async function loadExample(
  product: HttpTypes.StoreProduct | undefined
): Promise<SavingsExample | null> {
  const variant = product?.variants?.[0]
  const baseAmount = variant ? basePrice(variant) : null

  if (!variant || baseAmount === null) {
    return null
  }

  const tier = (await getVariantTiers([variant.id])).get(variant.id)?.[0]

  return tier
    ? { quantity: tier.minQuantity, baseAmount, tierAmount: tier.unitAmount }
    : null
}

// Cada bloco cai sozinho: uma API fora do ar esconde o bloco, não a home.
const orEmpty = <T>(
  block: string,
  promise: Promise<T>,
  fallback: T
): Promise<T> =>
  promise.catch((error: unknown) => {
    console.error(`[home] bloco "${block}" escondido:`, error)
    return fallback
  })

/**
 * O exemplo de economia de `/atacado`: o primeiro produto do destaque, ou o
 * primeiro do catálogo, como na home.
 */
export async function loadSavingsExample(): Promise<SavingsExample | null> {
  const featured = await loadFeatured(1)

  return loadExample(featured.products[0] ?? (await products({ limit: 1 }))[0])
}

export async function loadHome(): Promise<HomeData> {
  const [featured, categories, tiers] = await Promise.all([
    orEmpty("destaque", loadFeatured(), { collection: null, products: [] }),
    orEmpty(
      "categorias",
      listCategories({
        fields: "id,name,handle,rank,parent_category_id",
        parent_category_id: "null",
      }),
      []
    ),
    orEmpty("atacado", getStoreTiers(), []),
  ])

  const [items, example] = await Promise.all([
    loadCardData(featured.products),
    tiers.length === 0
      ? null
      : orEmpty(
          "exemplo de economia",
          (async () =>
            loadExample(
              featured.products[0] ?? (await products({ limit: 1 }))[0]
            ))(),
          null
        ),
  ])

  return {
    featured: featured.collection
      ? { title: featured.collection.title, items }
      : null,
    categories: categories
      .filter((category) => !category.parent_category_id)
      .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
      .map(({ handle, name }) => ({ handle, name })),
    tiers,
    example,
  }
}
