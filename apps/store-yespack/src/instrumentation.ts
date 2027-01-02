import * as Sentry from "@sentry/nextjs"
import { sentryOptions } from "@lib/sentry/options"

// Sentry do servidor (Node e edge). Sem NEXT_PUBLIC_SENTRY_DSN, nada muda.
export function register() {
  const options = sentryOptions(
    process.env.NEXT_PUBLIC_SENTRY_DSN,
    process.env.SENTRY_ENVIRONMENT
  )
  if (options) {
    Sentry.init(options)
  }
}

// Erros dos componentes do servidor, das rotas e do middleware.
export const onRequestError = Sentry.captureRequestError
