import { Metadata } from "next"
import { notFound } from "next/navigation"

import { getCategoryByHandle } from "@lib/data/categories"
import {
  loadCatalogPage,
  parsePage,
} from "@modules/yespack/catalog/catalog-page"
import CatalogView from "@modules/yespack/catalog/catalog-view"

type Props = {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ page?: string | string[] }>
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

  const page = parsePage((await props.searchParams).page)
  const catalog = await loadCatalogPage(page, { category_id: [category.id] })

  if (page > catalog.totalPages) {
    notFound()
  }

  return (
    <CatalogView
      title={category.name}
      description={category.description}
      basePath={`/categoria/${category.handle}`}
      catalog={catalog}
    />
  )
}
