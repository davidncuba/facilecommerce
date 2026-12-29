import { getRegion } from "@lib/data/regions"
import { HttpTypes } from "@medusajs/types"

import { STORE_COUNTRY } from "./region-constants"

export { STORE_COUNTRY, STORE_CURRENCY, STORE_LOCALE } from "./region-constants"

export async function getStoreRegion(): Promise<HttpTypes.StoreRegion> {
  const region = await getRegion(STORE_COUNTRY)

  if (!region) {
    throw new Error("Região do Brasil não encontrada no Medusa.")
  }

  return region
}
