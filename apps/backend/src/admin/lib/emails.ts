import { useQuery } from "@tanstack/react-query"
import { sdk } from "./sdk"

export type OrderEmailKind =
  | "order_confirmed"
  | "order_shipped"
  | "order_canceled"
  | "owner_new_order"

export type OrderEmailStatus = "sent" | "failed" | "pending" | "not_sent"

/** Formato de `GET /admin/orders/:id/emails`. */
export type OrderEmails = {
  email: string
  emails: {
    kind: OrderEmailKind
    fulfillment_id: string | null
    status: OrderEmailStatus
    sent_at: string | null
    reason: string | null
    to: string | null
  }[]
}

export type OrderEmailLine = OrderEmails["emails"][number]

export const ORDER_EMAIL_LABELS: Record<OrderEmailKind, string> = {
  order_confirmed: "Pedido confirmado",
  order_shipped: "Pedido enviado",
  order_canceled: "Pedido cancelado",
  owner_new_order: "Aviso de pedido novo",
}

export const ORDER_EMAIL_STATUS: Record<
  OrderEmailStatus,
  { label: string; color: "green" | "red" | "orange" | "grey" }
> = {
  sent: { label: "Enviado", color: "green" },
  failed: { label: "Falhou", color: "red" },
  pending: { label: "Enviando", color: "orange" },
  not_sent: { label: "Não enviado", color: "grey" },
}

/** `Enviado em dd/mm/aaaa hh:mm` quando há data; senão, o rótulo do status. */
export function orderEmailBadge({ status, sent_at }: OrderEmailLine) {
  const { label } = ORDER_EMAIL_STATUS[status]
  if (!sent_at) {
    return label
  }
  const date = new Date(sent_at)
  const time = date.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  })
  return `${label} em ${date.toLocaleDateString("pt-BR")} ${time}`
}

export const orderEmailsKey = (orderId: string) => ["order-emails", orderId]

export const useOrderEmails = (orderId: string) =>
  useQuery({
    queryKey: orderEmailsKey(orderId),
    queryFn: () =>
      sdk.client.fetch<OrderEmails>(`/admin/orders/${orderId}/emails`),
    // Os e-mails saem pelos eventos do pedido, sem invalidar a chave.
    refetchOnMount: "always",
  })
