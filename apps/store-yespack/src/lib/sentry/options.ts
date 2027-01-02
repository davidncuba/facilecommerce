import {
  NO_PERSONAL_DATA_COLLECTION,
  scrubBreadcrumb,
  scrubEvent,
} from "@facilecommerce/observability"

/** Só os erros: nada de tracing nem de replay na loja. */
const DROPPED_INTEGRATIONS = new Set(["BrowserTracing", "Replay", "ReplayCanvas"])

/**
 * As opções do Sentry da loja, iguais no servidor e no navegador: só erros,
 * sem dados pessoais (`beforeSend` limpa o evento inteiro). Sem DSN, `null`:
 * o Sentry fica desligado.
 */
export function sentryOptions(dsn: string | undefined, environment: string | undefined) {
  const value = dsn?.trim()
  if (!value) {
    return null
  }
  return {
    dsn: value,
    environment: environment?.trim() || "homolog",
    tracesSampleRate: 0,
    // Sem os cabeçalhos `sentry-trace`/`baggage` nas chamadas ao backend: o
    // CORS dele não os aceita, e sem tracing eles não servem para nada.
    tracePropagationTargets: [] as string[],
    // O `sendDefaultPii: false` do SDK 11, que tirou essa opção.
    dataCollection: NO_PERSONAL_DATA_COLLECTION,
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
    integrations: <T extends { name: string }>(defaults: T[]) =>
      defaults.filter((integration) => !DROPPED_INTEGRATIONS.has(integration.name)),
  }
}
