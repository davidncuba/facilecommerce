import { Metadata } from "next"
import { notFound } from "next/navigation"

import { getCategoryByHandle } from "@lib/data/categories"
import { parseCatalogParams } from "@lib/yespack/search/params"
import { loadFilteredCatalog } from "@modules/yespack/catalog/catalog-page"
import CatalogView from "@modules/yespack/catalog/catalog-view"

type Props = {
  params: Promise<{ slug: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

const findCategory = (slug: string) => getCategoryByHandle([slug])

export async function generateMetadata(props: Props): Promise<Metadata> {
  const category = await findCategory((await props.params).slug)

  if (!category) {
    return {}
  }

  return {
    title: category.name,
    description: category.description || undefined,
  }
}

export default async function CategoriaPage(props: Props) {
  const { slug } = await props.params
  const category = await findCategory(slug)

  if (!category) {
    notFound()
  }

  const filters = parseCatalogParams(await props.searchParams)
  const result = await loadFilteredCatalog(filters, {
    categoryName: category.name,
    categoryId: category.id,
  })

  if (result.catalog.page > result.catalog.totalPages) {
    notFound()
  }

  return (
    <CatalogView
      title={category.name}
      description={category.description}
      basePath={`/categoria/${category.handle}`}
      result={result}
      hideCategory
    />
  )
}
