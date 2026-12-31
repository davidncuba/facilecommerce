import type { MedusaContainer, NotificationDTO } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import type { EmailKind } from "./render"
import { emailKey, type EmailError } from "./send-order-email"

export type OrderEmailLine = {
  kind: EmailKind
  fulfillment_id: string | null
  status: "sent" | "failed" | "pending" | "not_sent"
  sent_at: string | null
  reason: string | null
  to: string | null
}

export type OrderForEmails = {
  id: string
  email: string
  canceled: boolean
  /** Os fulfillments com envio registrado, do mais antigo ao mais novo. */
  shippedFulfillmentIds: string[]
  errors: Record<string, EmailError>
}

const STATUS: Record<string, OrderEmailLine["status"]> = {
  success: "sent",
  failure: "failed",
  pending: "pending",
}

/** `updated_at` existe na tabela, mas falta no `NotificationDTO`. */
type Notification = NotificationDTO & { updated_at: Date | string }

const time = (value: Date | string) => new Date(value).getTime()

export async function loadOrderForEmails(
  container: MedusaContainer,
  orderId: string
): Promise<OrderForEmails> {
  const {
    data: [order],
  } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "order",
    fields: [
      "id",
      "email",
      "status",
      "metadata",
      "fulfillments.id",
      "fulfillments.shipped_at",
    ],
    filters: { id: orderId },
  })
  if (!order) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Pedido não encontrado.")
  }
  const row = order as unknown as {
    email?: string | null
    status?: string
    metadata?: Record<string, unknown> | null
    fulfillments?: ({ id: string; shipped_at?: Date | string | null } | null)[] | null
  }
  return {
    id: orderId,
    email: row.email ?? "",
    canceled: row.status === "canceled",
    shippedFulfillmentIds: (row.fulfillments ?? [])
      .flatMap((f) => (f?.shipped_at ? [{ id: f.id, at: time(f.shipped_at) }] : []))
      .sort((a, b) => a.at - b.at)
      .map((f) => f.id),
    errors: (row.metadata?.email_errors as Record<string, EmailError>) ?? {},
  }
}

/**
 * Os e-mails do pedido: o status é o da notificação mais recente (envio,
 * reenvio ou nova tentativa) e a razão é a da última falha em `email_errors`,
 * que pode existir sem notificação (falha antes do envio).
 */
export async function listOrderEmails(
  container: MedusaContainer,
  order: OrderForEmails
): Promise<OrderEmailLine[]> {
  const notifications = (await container
    .resolve(Modules.NOTIFICATION)
    .listNotifications(
      { resource_id: order.id },
      { take: null }
    )) as Notification[]
  const newestFirst = [...notifications].sort(
    (a, b) => time(b.updated_at) - time(a.updated_at)
  )

  const line = (kind: EmailKind, fulfillmentId?: string): OrderEmailLine => {
    const latest = newestFirst.find(
      (n) =>
        n.template === kind &&
        (!fulfillmentId || n.data?.fulfillment_id === fulfillmentId)
    )
    const status = (latest && STATUS[latest.status]) || "not_sent"
    return {
      kind,
      fulfillment_id: fulfillmentId ?? null,
      status,
      sent_at:
        latest && status === "sent" ? new Date(latest.updated_at).toISOString() : null,
      reason: order.errors[emailKey(kind, order.id, fulfillmentId)]?.reason ?? null,
      to: latest?.to ?? null,
    }
  }

  return [
    line("order_confirmed"),
    ...order.shippedFulfillmentIds.map((id) => line("order_shipped", id)),
    ...(order.canceled ? [line("order_canceled")] : []),
    line("owner_new_order"),
  ]
}
