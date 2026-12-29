import { Metadata } from "next"
import { notFound } from "next/navigation"

import ContentPage from "@modules/yespack/institucional/content-page"

import { getPolitica, POLITICAS } from "../../../../content/politicas"

type Props = { params: Promise<{ slug: string }> }

// Só as quatro políticas existem: qualquer outro slug é 404.
export const dynamicParams = false

export async function generateStaticParams() {
  return POLITICAS.map(({ slug }) => ({ slug }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const politica = getPolitica((await params).slug)

  if (!politica) {
    notFound()
  }

  return {
    title: politica.title,
    description: politica.description,
    alternates: { canonical: `/politicas/${politica.slug}` },
  }
}

export default async function PoliticaPage({ params }: Props) {
  const politica = getPolitica((await params).slug)

  if (!politica) {
    notFound()
  }

  return (
    <ContentPage
      title={politica.title}
      intro={politica.intro}
      sections={politica.sections}
    />
  )
}
