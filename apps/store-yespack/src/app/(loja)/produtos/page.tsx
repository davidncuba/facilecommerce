import { Metadata } from "next"
import { notFound } from "next/navigation"

import {
  loadCatalogPage,
  parsePage,
} from "@modules/yespack/catalog/catalog-page"
import CatalogView from "@modules/yespack/catalog/catalog-view"

export const metadata: Metadata = {
  title: "Todos os produtos",
  description: "Embalagens Yespack para docinhos, ovos de colher e presentes.",
}

export default async function ProdutosPage(props: {
  searchParams: Promise<{ page?: string | string[] }>
}) {
  const page = parsePage((await props.searchParams).page)
  const catalog = await loadCatalogPage(page)

  if (page > catalog.totalPages) {
    notFound()
  }

  return (
    <CatalogView
      title="Todos os produtos"
      basePath="/produtos"
      catalog={catalog}
    />
  )
}
