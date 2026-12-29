/*
 * Regras de exibição de quantidade e atacado. A validação que vale é a do
 * servidor; aqui só se normaliza e mostra.
 */

import { isEnglish } from "./labels"

export type WholesaleTier = {
  minQuantity: number
  maxQuantity: number | null
  unitAmount: number
}

const positiveOr1 = (value: number) =>
  Number.isFinite(value) && value > 0 ? value : 1

/** Número digitado no formato do `locale`; `NaN` quando não é número. */
export const parseQuantity = (raw: unknown, locale = "pt-BR"): number => {
  if (typeof raw === "number") return raw
  if (typeof raw !== "string") return NaN

  let text = raw.trim()
  if (isEnglish(locale)) {
    // en: "1,000" é mil; vírgula em outro lugar não é número
    if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(text)) text = text.replaceAll(",", "")
    return Number(text)
  }
  // pt-BR: "1.000" é mil; fora desse formato o ponto segue sendo decimal
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(text)) text = text.replaceAll(".", "")
  return Number(text.replace(",", "."))
}

/**
 * Menor múltiplo de `step` que seja >= `min` e >= o valor digitado.
 * Entrada inválida vale como o mínimo.
 */
export function normalizeQuantity(
  raw: unknown,
  opts: { min: number; step: number; locale?: string }
): number {
  const min = positiveOr1(opts.min)
  const step = positiveOr1(opts.step)
  const roundUp = (value: number) => Math.ceil(value / step) * step

  const result = roundUp(Math.max(parseQuantity(raw, opts.locale) || min, min))

  return Number.isSafeInteger(result) ? result : roundUp(min)
}

export function getActiveTier(
  tiers: WholesaleTier[],
  qty: number
): WholesaleTier | null {
  return tiers.reduce<WholesaleTier | null>((active, tier) => {
    const applies =
      qty >= tier.minQuantity &&
      (tier.maxQuantity === null || qty <= tier.maxQuantity)

    return applies && (!active || tier.minQuantity > active.minQuantity)
      ? tier
      : active
  }, null)
}

export function getNextTier(
  tiers: WholesaleTier[],
  qty: number
): { tier: WholesaleTier; missing: number } | null {
  const next = tiers.reduce<WholesaleTier | null>(
    (found, tier) =>
      tier.minQuantity > qty &&
      (!found || tier.minQuantity < found.minQuantity)
        ? tier
        : found,
    null
  )

  return next && { tier: next, missing: next.minQuantity - qty }
}
