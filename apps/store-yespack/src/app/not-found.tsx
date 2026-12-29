import { Metadata } from "next"
import Link from "next/link"

import { Button } from "@facilecommerce/ui/components/button"

export const metadata: Metadata = {
  title: "Página não encontrada",
}

export default function NotFound() {
  return (
    <div className="content-container flex min-h-[calc(100vh-64px)] flex-col items-center justify-center gap-4 text-center">
      <h1 className="font-heading text-2xl font-bold text-foreground">
        Página não encontrada
      </h1>
      <p className="text-sm text-muted-foreground">
        A página que você tentou acessar não existe.
      </p>
      <Button asChild>
        <Link href="/">Ir para a página inicial</Link>
      </Button>
    </div>
  )
}
