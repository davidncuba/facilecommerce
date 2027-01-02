import { Section, Text } from "@react-email/components"
import { formatDate } from "../format"
import type { EmailBrand } from "../../store-profile"
import type { OrderEmailView } from "../order-view"
import { COLORS, Layout, OrderSummary, STYLES } from "./layout"

export type OrderConfirmedProps = {
  view: OrderEmailView
  logoUrl: string
  brand: EmailBrand
}

export function OrderConfirmed({
  view,
  logoUrl,
  brand,
}: OrderConfirmedProps) {
  const { freight } = view
  const carrier = view.shipping?.carrier
  return (
    <Layout logoUrl={logoUrl} brand={brand} title="Recebemos o seu pedido">
      <Text style={STYLES.muted}>
        Pedido nº {view.displayId} · {formatDate(view.placedAt)}
      </Text>
      <OrderSummary view={view} />
      {freight ? (
        <Section
          style={{
            backgroundColor: COLORS.greenBox,
            padding: "12px 16px",
            margin: "0 0 16px",
          }}
        >
          <Text style={{ ...STYLES.text, margin: 0 }}>
            Prazo: até <strong>{freight.totalDays} dias úteis</strong> (
            {freight.productionDays} de produção + {freight.carrierDays} da
            transportadora{carrier ? ` ${carrier}` : ""})
          </Text>
        </Section>
      ) : null}
      <Text style={STYLES.text}>Pago pelo Mercado Pago.</Text>
      <Text style={STYLES.muted}>
        Parcelamentos com juros aparecem na fatura do cartão.
      </Text>
      {view.address ? (
        <Text style={STYLES.text}>
          <strong>Entrega em:</strong> {view.address}
        </Text>
      ) : null}
    </Layout>
  )
}
