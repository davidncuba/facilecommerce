import { createHash } from "node:crypto"
import type { FreightContext, QuoteRequest } from "../melhorenvio/types"
import { type FreeShippingRule, isFreeShippingActive } from "./free-shipping"
import { BR_STATES } from "./regions-br"
import { buildVolumes, type ShippingUnit, unitWeightGrams } from "./volumes"

export type FreightRule = FreeShippingRule

/*
 * A cotação é pública e o cálculo dos volumes cresce com unidades x volumes:
 * acima destes tetos o frete é combinado fora da loja.
 */
export const MAX_FREIGHT_UNITS = 20_000
export const MAX_FREIGHT_KG = 3_000

/** A UF em maiúsculas, também no formato "br-sp"; `null` se não existe. */
export function normalizeState(state: string | null | undefined): string | null {
  const uf = (state ?? "").trim().toUpperCase().replace(/^BR-/, "")
  return BR_STATES.includes(uf) ? uf : null
}

/** Os 8 dígitos do CEP, ou `null`. */
export function normalizePostalCode(
  postalCode: string | null | undefined
): string | null {
  const digits = (postalCode ?? "").replace(/[\s.-]/g, "")
  return /^\d{8}$/.test(digits) ? digits : null
}

const overLimit = (units: ShippingUnit[]) =>
  units.reduce((sum, u) => sum + u.quantity, 0) > MAX_FREIGHT_UNITS ||
  units.reduce((sum, u) => sum + u.quantity * (unitWeightGrams(u) ?? 0), 0) >
    MAX_FREIGHT_KG * 1000

/** A chave de uma cotação: a requisição e se o frete grátis vale. */
export const freightKey = (request: QuoteRequest, freeShipping: boolean) =>
  createHash("sha256")
    .update(JSON.stringify([request, freeShipping]))
    .digest("hex")

/**
 * O que o provider precisa para cotar o carrinho. Sem CEP, UF, origem, serviço
 * ou unidade, ou com um item sem dados de envio, `request` é `null`.
 */
export function buildFreightContext(input: {
  cart_id: string
  to_postal_code: string | null
  state: string | null
  units: ShippingUnit[]
  item_total: number
  rule: FreightRule | null
  from_postal_code: string
  services: number[]
  now: Date
}): FreightContext {
  const { from_postal_code, services } = input
  const to_postal_code = normalizePostalCode(input.to_postal_code)
  const state = normalizeState(input.state)
  // A ordem das linhas não pode mudar os volumes nem a chave.
  const units = [...input.units].sort(
    (a, b) =>
      a.variant_id.localeCompare(b.variant_id) || a.quantity - b.quantity
  )

  const none: FreightContext = {
    request: null,
    missing_variant_ids: [],
    production_days: 0,
    free_shipping: false,
    cache_key: "",
  }
  if (!units.length) {
    return none
  }
  if (overLimit(units)) {
    return {
      ...none,
      missing_variant_ids: [...new Set(units.map((u) => u.variant_id))],
    }
  }
  const built = buildVolumes(units)
  if (!built.ok) {
    return { ...none, missing_variant_ids: built.missing_variant_ids }
  }
  const { volumes, production_days } = built
  if (!to_postal_code || !state || !from_postal_code || !services.length) {
    return { ...none, production_days }
  }

  const free_shipping = isFreeShippingActive(input.rule, {
    subtotal: input.item_total,
    state,
    now: input.now,
  })
  const request = { from_postal_code, to_postal_code, volumes, services }
  return {
    request,
    missing_variant_ids: [],
    production_days,
    free_shipping,
    cache_key: freightKey(request, free_shipping),
  }
}
