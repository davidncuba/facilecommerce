import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { sendOrderEmail } from "../lib/email/send-order-email"

/**
 * Envio registrado: "foi enviado", um por fulfillment, salvo com
 * `no_notification`. O `id` do evento é o do fulfillment; o pedido vem do
 * vínculo dos dois.
 */
export default async function shipmentEmail({
  event: { data },
  container,
}: SubscriberArgs<{ id: string; no_notification?: boolean }>) {
  if (data.no_notification) {
    return
  }
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  let orderId: string | undefined
  try {
    const {
      data: [fulfillment],
    } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "fulfillment",
      fields: ["id", "order.id"],
      filters: { id: data.id },
    })
    orderId = (fulfillment as { order?: { id?: string } | null } | undefined)?.order?.id
  } catch (error) {
    const reason = (error as { message?: string })?.message ?? String(error)
    logger.error(`E-mail order_shipped: falha ao buscar o envio ${data.id}: ${reason}`)
    return
  }
  if (!orderId) {
    logger.warn(`E-mail order_shipped: o envio ${data.id} não tem pedido`)
    return
  }
  await sendOrderEmail(container, {
    kind: "order_shipped",
    orderId,
    fulfillmentId: data.id,
  })
}

export const config: SubscriberConfig = {
  event: "shipment.created",
}
