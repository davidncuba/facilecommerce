import { render } from "@react-email/render"
import { createElement, type ReactElement } from "react"
import type { EmailBrand } from "../store-profile"
import { formatBRL } from "./format"
import { OrderCanceled } from "./templates/order-canceled"
import { OrderConfirmed } from "./templates/order-confirmed"
import { OrderShipped, type Shipment } from "./templates/order-shipped"
import { OwnerNewOrder } from "./templates/owner-new-order"
import type { OrderEmailView } from "./order-view"

export type EmailKind =
  | "order_confirmed"
  | "order_shipped"
  | "order_canceled"
  | "owner_new_order"

type BaseInput = {
  view: OrderEmailView
  logoUrl: string
  brand: EmailBrand
}

export type EmailInputs = {
  order_confirmed: BaseInput
  order_shipped: BaseInput & { shipment: Shipment }
  order_canceled: BaseInput
  owner_new_order: BaseInput & { adminOrderUrl: string }
}

type Template<K extends EmailKind> = {
  subject: (view: OrderEmailView) => string
  body: (input: EmailInputs[K]) => ReactElement
}

const TEMPLATES: { [K in EmailKind]: Template<K> } = {
  order_confirmed: {
    subject: (view) => `Recebemos o seu pedido nº ${view.displayId}`,
    body: (input) => createElement(OrderConfirmed, input),
  },
  order_shipped: {
    subject: (view) => `O seu pedido nº ${view.displayId} foi enviado`,
    body: (input) => createElement(OrderShipped, input),
  },
  order_canceled: {
    subject: (view) => `O seu pedido nº ${view.displayId} foi cancelado`,
    body: (input) => createElement(OrderCanceled, input),
  },
  owner_new_order: {
    subject: (view) =>
      `Pedido novo nº ${view.displayId} — ${formatBRL(view.total)}`,
    body: (input) => createElement(OwnerNewOrder, input),
  },
}

export async function renderEmail<K extends EmailKind>(
  kind: K,
  input: EmailInputs[K]
): Promise<{ subject: string; html: string; text: string }> {
  const template: Template<K> = TEMPLATES[kind]
  const element = template.body(input)
  const [html, text] = await Promise.all([
    render(element),
    render(element, { plainText: true }),
  ])
  return { subject: template.subject(input.view), html, text }
}
