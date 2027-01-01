import { Link, Text } from "@react-email/components"
import type { EmailBrand } from "../../store-profile"
import type { OrderEmailView } from "../order-view"
import { Layout, STYLES } from "./layout"

export type Shipment = {
  carrier: string | null
  trackingNumbers: string[]
  trackingUrls: string[]
}

export type OrderShippedProps = {
  view: OrderEmailView
  logoUrl: string
  brand: EmailBrand
  shipment: Shipment
}

export function OrderShipped({
  view,
  logoUrl,
  brand,
  shipment,
}: OrderShippedProps) {
  // Um volume por etiqueta pode repetir o código e o link.
  const numbers = [...new Set(shipment.trackingNumbers.filter(Boolean))]
  // O admin aceita qualquer texto no link: só endereço da web vira link, o
  // resto fica de fora.
  const urls = [
    ...new Set(shipment.trackingUrls.filter((url) => /^https?:\/\//i.test(url))),
  ]
  return (
    <Layout logoUrl={logoUrl} brand={brand} title="O seu pedido foi enviado">
      <Text style={STYLES.muted}>Pedido nº {view.displayId}</Text>
      {shipment.carrier ? (
        <Text style={STYLES.text}>
          <strong>Transportadora:</strong> {shipment.carrier}
        </Text>
      ) : null}
      {numbers.length ? (
        <Text style={STYLES.text}>
          <strong>Código de rastreio:</strong> {numbers.join(", ")}
        </Text>
      ) : (
        <Text style={STYLES.text}>O código de rastreio chega em breve.</Text>
      )}
      {urls.map((url) => (
        <Text key={url} style={STYLES.text}>
          Acompanhe a entrega:{" "}
          <Link href={url} style={STYLES.link}>
            {url}
          </Link>
        </Text>
      ))}
      {view.address ? (
        <Text style={STYLES.text}>
          <strong>Entrega em:</strong> {view.address}
        </Text>
      ) : null}
    </Layout>
  )
}
