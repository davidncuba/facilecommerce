import "server-only"

import { listProducts } from "@lib/data/products"
import { STORE_COUNTRY } from "@lib/yespack/region-constants"
import { HttpTypes } from "@medusajs/types"

import { CARD_PRODUCT_FIELDS, loadCardData } from "./load-card-data"
import type { ProductCardData } from "./product-card-data"

export const PAGE_SIZE = 24

/** `?page=` válido (inteiro >= 1); qualquer outra coisa é a página 1. */
export function parsePage(raw: string | string[] | undefined): number {
  const value = Number(Array.isArray(raw) ? raw[0] : raw)

  return Number.isSafeInteger(value) && value >= 1 ? value : 1
}

export type CatalogPage = {
  items: ProductCardData[]
  page: number
  totalPages: number
}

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
    totalPages: Math.max(1, Math.ceil(count / PAGE_SIZE)),
  }
}
