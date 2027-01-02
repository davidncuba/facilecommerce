"use client"

import * as Sentry from "@sentry/nextjs"
import { useEffect } from "react"

/**
 * Último recurso, quando o próprio layout raiz falha: substitui o layout, por
 * isso traz o `<html>` e não depende do CSS nem dos componentes da loja.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  // Sem o Sentry ligado, não faz nada. O evento sai limpo pelo `beforeSend`.
  useEffect(() => {
    Sentry.captureException(error)
  }, [error])

  return (
    <html lang="pt-BR">
      <body
        style={{
          fontFamily: "system-ui, sans-serif",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "1rem",
          minHeight: "100vh",
          margin: 0,
          padding: "2rem",
          textAlign: "center",
        }}
      >
        <h1 style={{ fontSize: "1.5rem", margin: 0 }}>Algo deu errado</h1>
        <p style={{ margin: 0 }}>
          Não foi possível carregar a loja agora. Tente de novo em instantes.
        </p>
        <button
          type="button"
          onClick={() => reset()}
          style={{ padding: "0.75rem 1.5rem", fontSize: "1rem" }}
        >
          Tentar de novo
        </button>
      </body>
    </html>
  )
}
