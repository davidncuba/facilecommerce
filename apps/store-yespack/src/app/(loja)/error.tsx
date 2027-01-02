"use client"

import * as Sentry from "@sentry/nextjs"
import Link from "next/link"
import { useEffect } from "react"

import { Button } from "@facilecommerce/ui/components/button"

/** Falha ao montar uma página da loja: cabeçalho e rodapé ficam. */
export default function LojaError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error("[loja] erro na página:", error)
    // O erro pego aqui não chega ao Sentry sozinho. Sem DSN, não faz nada.
    Sentry.captureException(error)
  }, [error])

  return (
    <div className="content-container flex min-h-[60vh] flex-col items-center justify-center gap-4 py-16 text-center">
      <h1 className="font-heading text-2xl font-bold text-foreground">
        Algo deu errado
      </h1>
      <p className="text-sm text-muted-foreground">
        Não foi possível carregar esta página agora. Tente de novo em instantes.
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <Button onClick={() => reset()}>Tentar de novo</Button>
        <Button asChild variant="outline">
          <Link href="/">Ir para a página inicial</Link>
        </Button>
      </div>
    </div>
  )
}
