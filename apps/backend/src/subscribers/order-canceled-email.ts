import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { sendOrderEmail } from "../lib/email/send-order-email"

/** Pedido cancelado: avisa o cliente. */
export default async function orderCanceledEmail({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  await sendOrderEmail(container, { kind: "order_canceled", orderId: data.id })
}

export const config: SubscriberConfig = {
  event: "order.canceled",
}
