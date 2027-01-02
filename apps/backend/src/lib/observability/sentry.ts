import {
  NO_PERSONAL_DATA_COLLECTION,
  scrubBreadcrumb,
  scrubEvent,
} from "@facilecommerce/observability"
import type { MedusaErrorHandlerFunction } from "@medusajs/framework/http"
import {
  errorHandler as medusaErrorHandler,
  getHttpResponseFromError,
} from "@medusajs/framework/http"
import * as Sentry from "@sentry/node"
import type { AppEnv } from "../config/env"

/**
 * Liga o Sentry só para erros: sem tracing, sem dados pessoais (`beforeSend`
 * limpa o evento inteiro). Sem DSN não faz nada. `overrides` é dos testes,
 * que trocam o transporte por um falso.
 */
export function initSentry(
  config: AppEnv["sentry"],
  overrides: Partial<Sentry.NodeOptions> = {}
): boolean {
  if (!config) {
    return false
  }
  Sentry.init({
    dsn: config.dsn,
    environment: config.environment,
    tracesSampleRate: 0,
    // Sem `sentry-trace`/`baggage` nas chamadas ao Mercado Pago, ao Melhor
    // Envio e ao SES: sem tracing, eles não servem para nada.
    tracePropagationTargets: [],
    // O `sendDefaultPii: false` do SDK 11. O `satisfies` quebra o typecheck
    // quando o SDK ganhar uma categoria nova, para ela não entrar ligada.
    dataCollection:
      NO_PERSONAL_DATA_COLLECTION satisfies Sentry.ExhaustiveDataCollection,
    includeLocalVariables: false,
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
    ...overrides,
  })
  return true
}

const defaultErrorHandler = medusaErrorHandler()

/**
 * O tratador de erros da API: o erro que vira 5xx vai ao Sentry (o 4xx é do
 * cliente e só faria barulho), e a resposta continua a do tratador do Medusa.
 * Sem o Sentry ligado, `captureException` não faz nada.
 */
export const reportingErrorHandler: MedusaErrorHandlerFunction = (
  error,
  req,
  res,
  next
) => {
  if (getHttpResponseFromError(error).statusCode >= 500) {
    Sentry.captureException(error)
  }
  defaultErrorHandler(error, req, res, next)
}
