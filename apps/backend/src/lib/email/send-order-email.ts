import type {
  FilterableNotificationProps,
  MedusaContainer,
} from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import { isRetryableSesFailure } from "../../modules/ses-notification/service"
import { validateEnv } from "../config/env"
import { buildOrderEmailView, ORDER_EMAIL_FIELDS } from "./order-view"
import { renderEmail, type EmailKind } from "./render"
import type { Shipment } from "./templates/order-shipped"

export type SendOrderEmailInput = {
  kind: EmailKind
  orderId: string
  /** Só no `order_shipped`: cada fulfillment tem o seu e-mail. */
  fulfillmentId?: string
  /** Reenvio pelo admin: manda de novo mesmo com um envio que deu certo. */
  resend?: boolean
}

export type SendOrderEmailResult = {
  status: "sent" | "skipped" | "failed"
  reason?: string
}

/** Uma entrada de `order.metadata.email_errors`, pela chave do e-mail. */
export type EmailError = { reason: string; at: string }

type Metadata = Record<string, unknown>

/** Chave do e-mail: a `idempotency_key` da notificação e a trava do envio. */
export function emailKey(
  kind: EmailKind,
  orderId: string,
  fulfillmentId?: string
): string {
  if (kind === "order_shipped") {
    if (!fulfillmentId) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "O e-mail de envio precisa do fulfillment."
      )
    }
    return `${kind}:${orderId}:${fulfillmentId}`
  }
  return `${kind}:${orderId}`
}

/** Segundos de espera pela trava: o envio em curso termina antes. */
const LOCK_TIMEOUT = 60

/** Fora de produção, sem o SES: o provider `local` só escreve no log. */
const LOCAL_EMAIL = {
  ownerTo: "contato@yespack.com.br",
  adminUrl: "http://localhost:9000",
  backendUrl: "http://localhost:9000",
}

/** Erro só com o que é seguro guardar e logar: a última linha, curta. */
class EmailFailure extends Error {}

/**
 * O Notification Module embrulha o erro do provider em "Failed to send
 * notification with id ...:\n<mensagem>": a razão é a última linha. As do
 * provider do SES nunca levam endereço.
 */
function reasonOf(error: unknown): string {
  const message = (error as { message?: string })?.message ?? String(error)
  const line = message.trim().split("\n").pop()?.trim() || "Falha ao enviar o e-mail."
  return line.slice(0, 300)
}

const customerKinds: EmailKind[] = ["order_confirmed", "order_shipped", "order_canceled"]

async function loadShipment(
  container: MedusaContainer,
  orderId: string,
  fulfillmentId: string
): Promise<{ carrier: string | null; trackingNumbers: string[]; trackingUrls: string[] }> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const {
    data: [fulfillment],
  } = await query.graph({
    entity: "fulfillment",
    fields: ["id", "order.id", "labels.*", "shipping_option.name"],
    filters: { id: fulfillmentId },
  })
  const row = fulfillment as
    | {
        order?: { id?: string } | null
        labels?: ({ tracking_number?: string | null; tracking_url?: string | null } | null)[]
        shipping_option?: { name?: string | null } | null
      }
    | undefined
  if (!row || row.order?.id !== orderId) {
    throw new EmailFailure("O envio não pertence ao pedido.")
  }
  const labels = (row.labels ?? []).flatMap((label) => (label ? [label] : []))
  return {
    carrier: row.shipping_option?.name || null,
    trackingNumbers: labels.map((label) => label.tracking_number ?? "").filter(Boolean),
    trackingUrls: labels.map((label) => label.tracking_url ?? "").filter(Boolean),
  }
}

/** Grava ou apaga a falha do e-mail no pedido, sem tocar no resto. */
async function writeEmailError(
  container: MedusaContainer,
  orderId: string,
  key: string,
  error: EmailError | null
): Promise<void> {
  // Os e-mails do mesmo pedido gravam na mesma chave do metadata.
  await container.resolve(Modules.LOCKING).execute(
    `email-errors:${orderId}`,
    async () => {
      const orders = container.resolve(Modules.ORDER)
      const order = await orders.retrieveOrder(orderId, { select: ["id", "metadata"] })
      const metadata: Metadata = { ...(order.metadata ?? {}) }
      const errors = { ...((metadata.email_errors as Record<string, EmailError>) ?? {}) }
      if (!error && !(key in errors)) {
        return
      }
      if (error) {
        errors[key] = error
      } else {
        delete errors[key]
      }
      await orders.updateOrders(orderId, {
        metadata: { ...metadata, email_errors: errors },
      })
    },
    { timeout: LOCK_TIMEOUT }
  )
}

/** A gravação da falha também não sobe: o e-mail já saiu ou já falhou. */
async function setEmailError(
  container: MedusaContainer,
  orderId: string,
  key: string,
  error: EmailError | null
): Promise<void> {
  try {
    await writeEmailError(container, orderId, key, error)
  } catch (failure) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(`E-mail: não foi possível gravar email_errors no pedido ${orderId}: ${reasonOf(failure)}`)
  }
}

async function deliver(
  container: MedusaContainer,
  input: SendOrderEmailInput,
  key: string
): Promise<SendOrderEmailResult> {
  const { kind, orderId, fulfillmentId, resend } = input
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const notifications = container.resolve(Modules.NOTIFICATION)

  if (!resend) {
    // O módulo também pula a chave com `success` ou `pending`, mas em silêncio.
    // A coluna existe e é filtrável; só falta nos tipos do módulo.
    const existing = await notifications.listNotifications({
      idempotency_key: key,
    } as FilterableNotificationProps)
    if (existing.some((row) => row.status !== "failure")) {
      return { status: "skipped" }
    }
  }

  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const {
    data: [order],
  } = await query.graph({
    entity: "order",
    fields: ORDER_EMAIL_FIELDS,
    filters: { id: orderId },
  })
  if (!order) {
    logger.error(`E-mail ${kind}: pedido ${orderId} não encontrado`)
    return { status: "failed", reason: "Pedido não encontrado." }
  }

  try {
    const email = validateEnv(process.env).email ?? LOCAL_EMAIL
    const view = buildOrderEmailView(order as Parameters<typeof buildOrderEmailView>[0])
    const logoUrl = `${email.backendUrl}/email/logo`
    const to = customerKinds.includes(kind) ? view.email : email.ownerTo
    if (!to) {
      throw new EmailFailure("O pedido não tem e-mail.")
    }

    let content: { subject: string; html: string; text: string }
    if (kind === "order_shipped") {
      const shipment: Shipment = await loadShipment(container, orderId, fulfillmentId!)
      // A transportadora do frete cotado é mais exata que o nome da opção.
      shipment.carrier = view.shipping?.carrier || shipment.carrier
      content = await renderEmail(kind, { view, logoUrl, shipment })
    } else if (kind === "owner_new_order") {
      content = await renderEmail(kind, {
        view,
        logoUrl,
        adminOrderUrl: `${email.adminUrl}/app/orders/${orderId}`,
      })
    } else {
      content = await renderEmail(kind, { view, logoUrl })
    }

    await notifications.createNotifications({
      to,
      channel: "email",
      template: kind,
      resource_id: orderId,
      resource_type: "order",
      content,
      ...(fulfillmentId && { data: { fulfillment_id: fulfillmentId } }),
      idempotency_key: resend ? `${key}:resend:${Date.now()}` : key,
    })
  } catch (error) {
    const reason = reasonOf(error)
    await setEmailError(container, orderId, key, { reason, at: new Date().toISOString() })
    logger.error(`E-mail ${kind}: falha no pedido ${orderId}: ${reason}`)
    if (isRetryableSesFailure(reason)) {
      // O evento tenta de novo; a notificação `failure` é reenviada.
      throw error
    }
    return { status: "failed", reason }
  }

  await setEmailError(container, orderId, key, null)
  logger.info(`E-mail ${kind}: enviado no pedido ${orderId}`)
  return { status: "sent" }
}

/**
 * Manda um e-mail do pedido pelo Notification Module, uma vez por chave
 * (`emailKey`): a trava do Locking Module segura entregas simultâneas do mesmo
 * evento, e uma notificação que deu certo faz a próxima chamada pular. A falha
 * fica em `order.metadata.email_errors` e nunca sobe, a não ser a retryable
 * (limite do SES, rede), relançada depois de gravada. O reenvio usa uma chave
 * nova e não pula.
 */
export async function sendOrderEmail(
  container: MedusaContainer,
  input: SendOrderEmailInput
): Promise<SendOrderEmailResult> {
  const key = emailKey(input.kind, input.orderId, input.fulfillmentId)
  try {
    return await container
      .resolve(Modules.LOCKING)
      .execute(`email:${key}`, () => deliver(container, input, key), {
        timeout: LOCK_TIMEOUT,
      })
  } catch (error) {
    const reason = reasonOf(error)
    if (isRetryableSesFailure(reason)) {
      throw error
    }
    // Banco ou trava, antes do envio: só o log.
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(`E-mail ${input.kind}: falha no pedido ${input.orderId}: ${reason}`)
    return { status: "failed", reason }
  }
}
