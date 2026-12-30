import type { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

/** O `id` de `widgets/order-payment-flags-widget`. */
export const WIDGET_ID = "order-payment-flags"

const ZONE = "order.details"

/**
 * Roda uma vez, em `medusa db:migrate`: no layout padrão do pedido, o quadro de
 * marcas de pagamento vem antes das seções do Medusa (ordem 0). O Medusa 2.25
 * ignora o `.before` da zona. O resto do layout padrão fica como está.
 */
export default async function orderPaymentFlagsLayout({
  container,
}: {
  container: MedusaContainer
}) {
  // Direto no serviço: o workflow do core exige um usuário, e o padrão não tem.
  const settings = container.resolve(Modules.SETTINGS)
  const current = await settings.getSystemDefaultLayoutConfiguration(ZONE)
  const widgets = current?.configuration.widgets ?? {}
  const key = `widget:${WIDGET_ID}`
  if (widgets[key]) {
    return
  }
  await settings.setSystemDefaultLayoutConfiguration(ZONE, {
    widgets: { ...widgets, [key]: { order: -1 } },
  })
}
