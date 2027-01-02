import { Text } from "@react-email/components"
import type { EmailBrand } from "../../store-profile"
import type { OrderEmailView } from "../order-view"
import { Layout, OrderSummary, STYLES } from "./layout"

export type OrderCanceledProps = {
  view: OrderEmailView
  logoUrl: string
  brand: EmailBrand
}

export function OrderCanceled({
  view,
  logoUrl,
  brand,
}: OrderCanceledProps) {
  return (
    <Layout logoUrl={logoUrl} brand={brand} title="O seu pedido foi cancelado">
      <Text style={STYLES.muted}>Pedido nº {view.displayId}</Text>
      <Text style={STYLES.text}>
        Se houve cobrança, o valor será devolvido pelo Mercado Pago. No cartão,
        pode levar até duas faturas; no PIX, volta para a conta de origem.
      </Text>
      <OrderSummary view={view} />
    </Layout>
  )
}
