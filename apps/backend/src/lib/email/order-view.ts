import type { FreightRecord } from "../melhorenvio/types"
import { PAYMENT_FLAG_LABELS, type PaymentFlag } from "../mercadopago/flags"

/** Os campos do `query.graph` de `order` que a visão lê. */
export const ORDER_EMAIL_FIELDS: string[] = [
  "id",
  "display_id",
  "email",
  "created_at",
  "metadata",
  "total",
  // Totais do pedido; `original_order_total` não zera no cancelamento.
  "summary",
  "discount_total",
  "items.*",
  "items.adjustments.*",
  "shipping_methods.*",
  "shipping_methods.adjustments.*",
  "shipping_address.*",
]

/** O pedido como os e-mails o mostram; valores em reais. */
export type OrderEmailView = {
  id: string
  displayId: number
  email: string
  /** ISO 8601. */
  placedAt: string
  items: {
    title: string
    variant: string | null
    quantity: number
    unitPrice: number
    total: number
  }[]
  subtotal: number
  discount: number
  promoCodes: string[]
  shipping: {
    name: string
    carrier: string | null
    amount: number
    free: boolean
  } | null
  total: number
  freight: {
    productionDays: number
    carrierDays: number
    totalDays: number
  } | null
  address: string | null
  flags: string[]
}

/** O valor chega como número, texto, `BigNumber` ou `{ value }` do Medusa. */
type Amount = number | string | { valueOf(): unknown } | null | undefined

type Adjustment = { code?: string | null } | null

type OrderInput = {
  id: string
  display_id?: number | null
  email?: string | null
  created_at?: Date | string | null
  metadata?: Record<string, unknown> | null
  total?: Amount
  summary?: { original_order_total?: Amount } | null
  discount_total?: Amount
  items?:
    | ({
        title?: string | null
        product_title?: string | null
        variant_title?: string | null
        quantity?: Amount
        unit_price?: Amount
        adjustments?: Adjustment[] | null
      } | null)[]
    | null
  shipping_methods?:
    | ({
        name?: string | null
        amount?: Amount
        data?: Record<string, unknown> | null
        adjustments?: Adjustment[] | null
      } | null)[]
    | null
  shipping_address?: {
    address_1?: string | null
    address_2?: string | null
    city?: string | null
    province?: string | null
    postal_code?: string | null
    metadata?: Record<string, unknown> | null
  } | null
}

function toNumber(value: Amount): number {
  const raw =
    value && typeof value === "object" && "value" in value
      ? (value as { value: unknown }).value
      : value
  const number = Number(raw ?? 0)
  return Number.isFinite(number) ? number : 0
}

/** Soma de reais sem o resto do ponto flutuante. */
const cents = (value: number) => Math.round(value * 100) / 100

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "")

function addressLine(address: OrderInput["shipping_address"]): string | null {
  if (!address) {
    return null
  }
  const postal = text(address.postal_code)
  const line = [
    [
      text(address.address_1),
      text(address.metadata?.number),
      text(address.address_2),
    ]
      .filter(Boolean)
      .join(", "),
    text(address.metadata?.neighborhood),
    [text(address.city), text(address.province).toUpperCase()]
      .filter(Boolean)
      .join("/"),
    /^\d{8}$/.test(postal)
      ? `${postal.slice(0, 5)}-${postal.slice(5)}`
      : postal,
  ]
    .filter(Boolean)
    .join(" — ")
  return line || null
}

function paymentFlagLabels(metadata: OrderInput["metadata"]): string[] {
  const flags = Array.isArray(metadata?.payment_flags)
    ? (metadata.payment_flags as Partial<PaymentFlag>[])
    : []
  const labels = flags.flatMap((flag) =>
    flag?.type && PAYMENT_FLAG_LABELS[flag.type]
      ? [PAYMENT_FLAG_LABELS[flag.type]]
      : []
  )
  return [...new Set(labels)]
}

export function buildOrderEmailView(order: OrderInput): OrderEmailView {
  const lines = (order.items ?? []).flatMap((item) => (item ? [item] : []))
  const methods = (order.shipping_methods ?? []).flatMap((method) =>
    method ? [method] : []
  )
  const items = lines.map((item) => {
    const quantity = toNumber(item.quantity)
    const unitPrice = toNumber(item.unit_price)
    return {
      title: item.product_title || item.title || "",
      variant: item.variant_title || null,
      quantity,
      unitPrice,
      total: cents(quantity * unitPrice),
    }
  })
  const promoCodes = [...lines, ...methods].flatMap((line) =>
    (line.adjustments ?? []).flatMap((adjustment) =>
      adjustment?.code ? [adjustment.code] : []
    )
  )

  const method = methods[0]
  const record = method?.data?.freight as FreightRecord | undefined
  const freight = typeof record?.charged_price === "number" ? record : null
  const amount = freight ? freight.charged_price : toNumber(method?.amount)

  return {
    id: order.id,
    displayId: order.display_id ?? 0,
    email: order.email ?? "",
    placedAt: new Date(order.created_at ?? Date.now()).toISOString(),
    items,
    subtotal: cents(items.reduce((sum, item) => sum + item.total, 0)),
    discount: toNumber(order.discount_total),
    promoCodes: [...new Set(promoCodes)],
    shipping: method
      ? {
          name: method.name || freight?.name || "",
          carrier: freight?.carrier || null,
          amount,
          free: freight ? freight.free_shipping : amount === 0,
        }
      : null,
    // O cancelamento lança um crédito que zera `total`; o e-mail mostra o
    // valor do pedido como foi feito.
    total: toNumber(order.summary?.original_order_total ?? order.total),
    freight: freight
      ? {
          productionDays: freight.production_days,
          carrierDays: freight.carrier_days,
          totalDays: freight.total_days,
        }
      : null,
    address: addressLine(order.shipping_address),
    flags: [
      ...paymentFlagLabels(order.metadata),
      ...(freight?.honored ? ["Frete honrado"] : []),
    ],
  }
}
