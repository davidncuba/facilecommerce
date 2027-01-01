// O `medusa start` chama `register` antes de subir a API. Aqui só liga o
// Sentry (erros, sem tracing e sem dados pessoais); sem SENTRY_DSN, nada muda.
import { validateEnv } from "./src/lib/config/env"
import { initSentry } from "./src/lib/observability/sentry"

export function register() {
  initSentry(validateEnv(process.env).sentry)
}
