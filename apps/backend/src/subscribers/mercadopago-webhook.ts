import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import {
  ContainerRegistrationKeys,
  PaymentWebhookEvents,
} from "@medusajs/framework/utils"
import { validateEnv } from "../lib/config/env"
import {
  isRetryableMercadoPagoError,
  reconcileMercadoPagoOrder,
} from "../lib/mercadopago/reconcile"
import { verifyWebhookSignature } from "../lib/mercadopago/signature"
import { describeExternalError } from "../lib/log/safe-error"

/** `<identifier>_<id>` da rota `/hooks/payment/mercadopago_mercadopago`. */
const PROVIDER = "mercadopago_mercadopago"

type WebhookEvent = {
  provider?: string
  payload?: {
    data?: { type?: unknown; data?: { id?: unknown } }
    headers?: Record<string, string | string[] | undefined>
  }
}

const header = (
  headers: Record<string, string | string[] | undefined>,
  name: string
) => [headers[name]].flat()[0]

/**
 * A notificação só diz qual Order olhar: com a assinatura conferida, a
 * reconciliação consulta a API do MP. Um erro transitório do MP (ou 429)
 * relança, para o event bus tentar de novo. Nunca loga o corpo nem os
 * cabeçalhos.
 */
export default async function mercadoPagoWebhook({
  event: { data },
  container,
}: SubscriberArgs<WebhookEvent>) {
  if (data?.provider !== PROVIDER) {
    return
  }
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const config = validateEnv(process.env).mercadopago
  if (!config) {
    return
  }

  const body = data.payload?.data
  const headers = data.payload?.headers ?? {}
  const rawId = body?.data?.id
  const dataId =
    typeof rawId === "string" || typeof rawId === "number" ? String(rawId) : undefined
  const valid = verifyWebhookSignature({
    secret: config.webhookSecret,
    signatureHeader: header(headers, "x-signature"),
    requestId: header(headers, "x-request-id"),
    dataId,
  })
  if (!valid || !dataId) {
    logger.warn("Mercado Pago: notificação com assinatura inválida, ignorada")
    return
  }
  if (body?.type !== "order") {
    return
  }

  try {
    const outcome = await reconcileMercadoPagoOrder(container, dataId)
    logger.info(
      `Mercado Pago: Order ${dataId} reconciliada (${outcome.kind}${
        outcome.order_id ? `, pedido ${outcome.order_id}` : ""
      })`
    )
  } catch (error) {
    if (isRetryableMercadoPagoError(error)) {
      throw error
    }
    const reason = describeExternalError(error)
    logger.error(`Mercado Pago: falha ao reconciliar a Order ${dataId}: ${reason}`)
  }
}

export const config: SubscriberConfig = {
  event: PaymentWebhookEvents.WebhookReceived,
}
