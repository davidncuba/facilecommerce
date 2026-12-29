import { listCategories } from "@lib/data/categories"
import { HttpTypes } from "@medusajs/types"

import { isWholesaleEnabled } from "./wholesale"

export type NavLink = { label: string; href: string }

export type StoreNavigation = {
  categories: NavLink[]
  wholesale: boolean
}

const byRank = (
  a: HttpTypes.StoreProductCategory,
  b: HttpTypes.StoreProductCategory
) => (a.rank ?? 0) - (b.rank ?? 0)

/** Categorias de nível 1 e a flag de atacado, para o cabeçalho e o rodapé. */
export async function getStoreNavigation(): Promise<StoreNavigation> {
  const [categories, wholesale] = await Promise.all([
    listCategories({
      fields: "id,name,handle,rank,parent_category_id",
      parent_category_id: "null",
    }),
    isWholesaleEnabled(),
  ])

  return {
    categories: categories
      .filter((category) => !category.parent_category_id)
      .sort(byRank)
      .map((category) => ({
        label: category.name,
        href: `/categoria/${category.handle}`,
      })),
    wholesale,
  }
}
