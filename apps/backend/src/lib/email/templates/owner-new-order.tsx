import { Link, Text } from "@react-email/components"
import { formatBRL, formatDate } from "../format"
import type { EmailBrand } from "../../store-profile"
import type { OrderEmailView } from "../order-view"
import { Layout, OrderSummary, STYLES } from "./layout"

export type OwnerNewOrderProps = {
  view: OrderEmailView
  logoUrl: string
  brand: EmailBrand
  adminOrderUrl: string
}

export function OwnerNewOrder({
  view,
  logoUrl,
  brand,
  adminOrderUrl,
}: OwnerNewOrderProps) {
  return (
    <Layout logoUrl={logoUrl} brand={brand} title="Pedido novo">
      <Text style={STYLES.muted}>
        Pedido nº {view.displayId} · {formatDate(view.placedAt)}
      </Text>
      <Text style={STYLES.text}>
        <strong>Total:</strong> {formatBRL(view.total)}
        <br />
        <strong>Cliente:</strong> {view.email}
      </Text>
      {view.flags.map((flag) => (
        <Text key={flag} style={STYLES.text}>
          <strong>Atenção: {flag}</strong>
        </Text>
      ))}
      <OrderSummary view={view} />
      <Text style={STYLES.text}>
        <Link href={adminOrderUrl} style={STYLES.link}>
          Abrir o pedido no admin
        </Link>
      </Text>
    </Layout>
  )
}
