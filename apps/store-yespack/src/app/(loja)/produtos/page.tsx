import { Metadata } from "next"
import { notFound } from "next/navigation"

import { parseCatalogParams } from "@lib/yespack/search/params"
import { loadFilteredCatalog } from "@modules/yespack/catalog/catalog-page"
import CatalogView from "@modules/yespack/catalog/catalog-view"

export const metadata: Metadata = {
  title: "Todos os produtos",
  description: "Embalagens Yespack para docinhos, ovos de colher e presentes.",
}

export default async function ProdutosPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const filters = parseCatalogParams(await props.searchParams)
  const result = await loadFilteredCatalog(filters, {})

  if (result.catalog.page > result.catalog.totalPages) {
    notFound()
  }

  // Com a busca fora do ar a grade é a do catálogo todo, sem o texto buscado.
  const q = result.kind === "search" ? result.filters.q : null

  return (
    <CatalogView
      title={q ? `Resultados para "${q}"` : "Todos os produtos"}
      basePath="/produtos"
      result={result}
    />
  )
}
