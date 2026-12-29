import { Metadata } from "next"

import QuoteForm from "@modules/yespack/quote/quote-form"

export const metadata: Metadata = {
  title: "Personalizadas",
  description:
    "Peça um orçamento de caixas personalizadas Yespack, com a sua marca ou na medida que você precisa.",
  alternates: { canonical: "/personalizadas" },
}

export default function PersonalizadasPage() {
  return (
    <div className="content-container flex max-w-3xl flex-col gap-8 py-8 sm:py-12">
      <header className="flex flex-col gap-2">
        <h1 className="font-heading text-2xl font-bold text-foreground sm:text-3xl">
          Personalizadas
        </h1>
        <p className="text-base text-muted-foreground">
          Conte o que você precisa e respondemos com um orçamento.
        </p>
      </header>
      <QuoteForm />
    </div>
  )
}
