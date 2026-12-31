import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { sendOrderEmail } from "../lib/email/send-order-email"

/**
 * Pedido criado: a confirmação ao cliente e o aviso ao dono. Um não espera o
 * outro. A falha transitória do SES já foi tentada de novo pelo SDK da AWS,
 * dentro do envio (até 3 vezes); se persistir, fica em `email_errors` para o
 * dono reenviar e sobe depois dos dois, só para o event bus registrar.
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
