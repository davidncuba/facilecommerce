import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { sendOrderEmail } from "../lib/email/send-order-email"

/**
 * Pedido criado: a confirmação ao cliente e o aviso ao dono. Um não espera o
 * outro; a falha retryable de qualquer um sobe depois dos dois, para o evento
 * tentar de novo (o que já saiu é pulado).
 */
export default async function orderEmails({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  const results = await Promise.allSettled([
    sendOrderEmail(container, { kind: "order_confirmed", orderId: data.id }),
    sendOrderEmail(container, { kind: "owner_new_order", orderId: data.id }),
  ])
  const failed = results.find((result) => result.status === "rejected")
  if (failed) {
    throw (failed as PromiseRejectedResult).reason
  }
}

export const config: SubscriberConfig = {
  event: "order.placed",
}
