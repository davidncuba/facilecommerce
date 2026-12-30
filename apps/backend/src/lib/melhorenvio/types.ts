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
}
