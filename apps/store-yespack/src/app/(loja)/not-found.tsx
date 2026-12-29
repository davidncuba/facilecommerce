import { Metadata } from "next"
import Link from "next/link"

import { Button } from "@facilecommerce/ui/components/button"

export const metadata: Metadata = {
  title: "Página não encontrada",
}

export default function NotFound() {
  return (
    <div className="content-container flex min-h-[60vh] flex-col items-center justify-center gap-4 py-16 text-center">
      <h1 className="font-heading text-2xl font-bold text-foreground">
        Página não encontrada
      </h1>
      <p className="text-sm text-muted-foreground">
        Esta página não existe ou ainda está em construção.
      </p>
      <Button asChild>
        <Link href="/">Ir para a página inicial</Link>
      </Button>
    </div>
  )
}
