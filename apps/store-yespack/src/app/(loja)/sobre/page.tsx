import { Metadata } from "next"
import Link from "next/link"

import { Button } from "@facilecommerce/ui/components/button"
import ContentPage from "@modules/yespack/institucional/content-page"

import { SOBRE } from "../../../content/sobre"

export const metadata: Metadata = {
  title: SOBRE.title,
  description: "Fabricação própria, história e contato da Yespack.",
  alternates: { canonical: "/sobre" },
}

export default function SobrePage() {
  return (
    <ContentPage
      title={SOBRE.title}
      intro={SOBRE.intro}
      sections={SOBRE.sections}
    >
      <Button asChild className="self-start">
        <Link href="/personalizadas" prefetch={false}>
          Pedir orçamento
        </Link>
      </Button>
    </ContentPage>
  )
}
