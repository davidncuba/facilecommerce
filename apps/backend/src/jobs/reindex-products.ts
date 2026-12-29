import { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

/**
 * Price lists emit no events, so a promotion starting, ending or changing
 * leaves the indexed prices behind. Rebuilding the product index every hour
 * bounds that lag.
 */
export default async function reindexProducts(container: MedusaContainer) {
  await container.resolve(Modules.SEARCH).reindex({ index: "product" })
}

export const config = {
  name: "reindex-products",
  schedule: "0 * * * *",
}
