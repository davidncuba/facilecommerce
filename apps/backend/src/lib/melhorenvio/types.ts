import type { Volume } from "../shipping/volumes"

export type MelhorEnvioService = { id: number; name: string; carrier: string }

export type QuoteRequest = {
  from_postal_code: string
  to_postal_code: string
  volumes: Volume[]
  services: number[]
}

export type ServiceQuote = {
  service_id: number
  name: string
  carrier: string
  price: number
  delivery_days: number
}

export type QuoteResult =
  | { ok: true; quotes: ServiceQuote[] }
  | { ok: false; reason: "unavailable" }

/** O que o hook de cálculo põe em `context.melhorenvio`. */
export type FreightContext = {
  request: QuoteRequest | null
  missing_variant_ids: string[]
  production_days: number
  free_shipping: boolean
  cache_key: string
}

export type FreightQuote = {
  key: string
  result: QuoteResult
  production_days: number
  free_shipping: boolean
  cheapest_service_id: number | null
  volumes: Volume[]
  quoted_at: string
}

/** Por que o pedido saiu com um frete que a cotação atual não confirma. */
export type HonoredReason =
  | "rule_ended"
  | "price_changed"
  | "melhorenvio_unavailable"

/** `shipping_method.data.freight`: o frete registrado no carrinho e no pedido. */
export type FreightRecord = {
  service_id: number
  name: string
  carrier: string
  real_price: number
  charged_price: number
  free_shipping: boolean
  carrier_days: number
  production_days: number
  total_days: number
  volumes: Volume[]
  quoted_at: string
  /** O valor pago foi mantido apesar da cotação atual. */
  honored?: true | null
  honored_reason?: HonoredReason | null
  /** A cotação atual na conclusão, quando houve. */
  current_quote?: {
    real_price: number
    carrier_days: number
    total_days: number
  } | null
}
