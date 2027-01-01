import type {
  FilterableNotificationProps,
  MedusaContainer,
} from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import {
  isRetryableSesFailure,
  sesFailureReason,
} from "../../modules/ses-notification/service"
import { validateEnv } from "../config/env"
import { errorName } from "../error-name"
import { updateOrderMetadata } from "../order-metadata"
import { loadCurrentStoreProfile } from "../store-profile"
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

/** Falha nossa, com mensagem segura de guardar e logar (sem dados pessoais). */
class EmailFailure extends MedusaError {
  constructor(message: string) {
    super(MedusaError.Types.INVALID_DATA, message)
  }
}

/** Chave do e-mail: a `idempotency_key` da notificação e a trava do envio. */
export function emailKey(
  kind: EmailKind,
  orderId: string,
  fulfillmentId?: string
): string {
  if (kind === "order_shipped") {
    if (!fulfillmentId) {
      throw new EmailFailure("O e-mail de envio precisa do fulfillment.")
    }
    return `${kind}:${orderId}:${fulfillmentId}`
  }
  return `${kind}:${orderId}`
}

/** Segundos de espera pela trava: o envio em curso termina antes. */
const LOCK_TIMEOUT = 60

/** Fora de produção, sem o SES: o provider `local` só escreve no log. */
const LOCAL_EMAIL = {
  // Só preenche o destinatário do log quando não há EMAIL_OWNER_TO.
  ownerTo: "dono@exemplo.invalid",
  adminUrl: "http://localhost:9000",
  backendUrl: "http://localhost:9000",
}

type EmailSettings = typeof LOCAL_EMAIL
let settings: EmailSettings | undefined

/** O ambiente é lido uma vez: não muda com o processo no ar. */
const emailSettings = (): EmailSettings =>
  (settings ??= validateEnv(process.env).email ?? {
    ...LOCAL_EMAIL,
    ownerTo: process.env.EMAIL_OWNER_TO?.trim() || LOCAL_EMAIL.ownerTo,
  })

let emailOff: boolean | undefined

/**
 * Loja em produção sem o SES (sem o recurso `email`): nenhum provider atende o
 * canal (config/modules.ts). Lido uma vez, como `emailSettings`.
 */
const storeWithoutEmail = (): boolean =>
  (emailOff ??= (() => {
    const env = validateEnv(process.env)
    return env.nodeEnv === "production" && !env.email
  })())

/** A razão de qualquer outra falha: a mensagem pode ter dados pessoais. */
const PREPARE_FAILURE = "Falha ao preparar o e-mail."

/**
 * A razão segura de guardar: a nossa, a do provider do SES (que o Notification
 * Module embrulha em "Failed to send notification...") ou a fixa.
 */
function reasonOf(error: unknown): string {
  if (error instanceof EmailFailure) {
    return error.message
  }
  const message = (error as { message?: unknown })?.message
  return (typeof message === "string" && sesFailureReason(message)) || PREPARE_FAILURE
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

/**
 * Grava (ou apaga, com `null`) a falha do e-mail em `order.metadata.email_errors`,
 * na trava do metadata do pedido. Nunca lança: o e-mail já saiu ou já falhou.
 */
export async function recordEmailError(
  container: MedusaContainer,
  orderId: string,
  key: string,
  error: EmailError | null
): Promise<void> {
  try {
    await updateOrderMetadata(container, orderId, (metadata) => {
      const errors = { ...((metadata.email_errors as Record<string, EmailError>) ?? {}) }
      if (!error && !(key in errors)) {
        return null
      }
      if (error) {
        errors[key] = error
      } else {
        delete errors[key]
      }
      return { ...metadata, email_errors: errors }
    })
  } catch (failure) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(
        `E-mail: não foi possível gravar email_errors no pedido ${orderId} (${errorName(failure)})`
      )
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
    // Um reenvio que deu certo tem outra chave: sem olhar o pedido, o módulo
    // reenviaria a `failure` da chave original quando o evento se repetisse.
    const orderRows = await notifications.listNotifications(
      { resource_id: orderId } as FilterableNotificationProps,
      { take: null }
    )
    const alreadySent = orderRows.some(
      (row) =>
        row.status === "success" &&
        row.template === kind &&
        (kind !== "order_shipped" || row.data?.fulfillment_id === fulfillmentId)
    )
    if (alreadySent) {
      return { status: "skipped" }
    }
    if (existing.some((row) => row.status !== "failure")) {
      // Pendente: um envio caiu no meio, ou ainda corre fora desta trava.
      logger.warn(`E-mail ${kind}: pulado no pedido ${orderId}, há um envio pendente`)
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
    throw new EmailFailure("Pedido não encontrado.")
  }

  const brand = loadCurrentStoreProfile().email
  if (!brand) {
    throw new EmailFailure("O perfil da loja não tem a seção email.")
  }
  const email = emailSettings()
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
    content = await renderEmail(kind, { view, logoUrl, brand, shipment })
  } else if (kind === "owner_new_order") {
    content = await renderEmail(kind, {
      view,
      logoUrl,
      brand,
      adminOrderUrl: `${email.adminUrl}/app/orders/${orderId}`,
    })
  } else {
    content = await renderEmail(kind, { view, logoUrl, brand })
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

  await recordEmailError(container, orderId, key, null)
  logger.info(`E-mail ${kind}: enviado no pedido ${orderId}`)
  return { status: "sent" }
}

/**
 * Grava e loga a falha; só a transitória (limite do SES, rede) sobe. As
 * tentativas já foram feitas pelo SDK, dentro do envio.
 */
async function fail(
  container: MedusaContainer,
  { kind, orderId }: SendOrderEmailInput,
  key: string | undefined,
  error: unknown
): Promise<SendOrderEmailResult> {
  const reason = reasonOf(error)
  if (key) {
    await recordEmailError(container, orderId, key, {
      reason,
      at: new Date().toISOString(),
    })
  }
  const detail = reason === PREPARE_FAILURE ? ` (${errorName(error)})` : ""
  container
    .resolve(ContainerRegistrationKeys.LOGGER)
    .error(`E-mail ${kind}: falha no pedido ${orderId}: ${reason}${detail}`)
  if (isRetryableSesFailure(reason)) {
    // Sobe ao event bus, que só registra: os eventos do core têm uma tentativa.
    // Se o evento for entregue outra vez, a notificação `failure` é reenviada.
    throw error
  }
  return { status: "failed", reason }
}

/**
 * Manda um e-mail do pedido pelo Notification Module, uma vez por chave
 * (`emailKey`): a trava do Locking Module segura entregas simultâneas do mesmo
 * evento, e uma notificação que deu certo (inclusive a de um reenvio) faz a
 * próxima chamada pular. Qualquer falha, antes ou durante o envio, fica em
 * `order.metadata.email_errors` e nunca sobe, a não ser a transitória,
 * relançada depois de gravada. A nova tentativa da falha transitória é a do SDK
 * da AWS, dentro do envio (até 3); se ainda falhar, o dono reenvia pelo admin.
 * O reenvio usa uma chave nova e não pula.
 */
export async function sendOrderEmail(
  container: MedusaContainer,
  input: SendOrderEmailInput
): Promise<SendOrderEmailResult> {
  let key: string | undefined
  try {
    if (storeWithoutEmail()) {
      // Nada gravado: sem notificação `success`, ligar o SES depois não pula
      // o e-mail deste pedido num reenvio ou num evento repetido.
      container
        .resolve(ContainerRegistrationKeys.LOGGER)
        .info(
          `E-mail ${input.kind}: não enviado no pedido ${input.orderId}, a loja está sem e-mail`
        )
      return { status: "skipped", reason: "A loja está sem e-mail configurado." }
    }
    key = emailKey(input.kind, input.orderId, input.fulfillmentId)
    const lockKey = `email:${key}`
    const emailId = key
    return await container
      .resolve(Modules.LOCKING)
      .execute(lockKey, () => deliver(container, input, emailId), {
        timeout: LOCK_TIMEOUT,
      })
  } catch (error) {
    return fail(container, input, key, error)
  }
}
