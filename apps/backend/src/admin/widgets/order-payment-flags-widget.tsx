import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types"
import { ExclamationCircle } from "@medusajs/icons"
import { Badge, Container, Heading, Text } from "@medusajs/ui"
import {
  describeFlag,
  PAYMENT_FLAG_LABELS,
  PaymentFlag,
} from "../lib/payment-flags"

const OrderPaymentFlagsWidget = ({ data }: DetailWidgetProps<AdminOrder>) => {
  const flags = data.metadata?.payment_flags as PaymentFlag[] | undefined
  if (!flags?.length) {
    return null
  }

  return (
    <Container className="border-ui-tag-orange-border divide-y border p-0">
      <div className="bg-ui-tag-orange-bg flex items-center gap-x-2 rounded-t-lg px-6 py-4">
        <ExclamationCircle className="text-ui-tag-orange-icon" />
        <Heading level="h2">Atenção ao pagamento</Heading>
      </div>
      {flags.map((flag, index) => (
        <div key={index} className="flex flex-col gap-y-1 px-6 py-4">
          <div className="flex items-center justify-between gap-x-4">
            <Badge size="2xsmall" color="orange">
              {PAYMENT_FLAG_LABELS[flag.type] ?? flag.type}
            </Badge>
            <Text size="small" className="text-ui-fg-subtle">
              {new Date(flag.at).toLocaleString("pt-BR", {
                dateStyle: "short",
                timeStyle: "short",
              })}
            </Text>
          </div>
          {describeFlag(flag).map((line) => (
            <Text key={line} size="small">
              {line}
            </Text>
          ))}
          <Text size="small" className="text-ui-fg-subtle break-all">
            Order no Mercado Pago: {flag.mp_order_id}
          </Text>
        </div>
      ))}
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "order.details.before",
  // O Medusa 2.25 ignora o `.before`: quem põe o quadro no topo é o layout
  // padrão, por este id (`migration-scripts/order-payment-flags-layout`).
  id: "order-payment-flags",
})

export default OrderPaymentFlagsWidget
