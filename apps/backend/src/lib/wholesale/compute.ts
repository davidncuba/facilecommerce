import type { Tier } from "../../modules/wholesale/validation"

export type { Tier }

export type TierPrice = {
  min_quantity: number
  max_quantity: number | null
  amount: number
}

export type TierOverride = { tier_min_quantity: number; unit_amount: number }

/**
 * Arredonda para centavos. `toPrecision(12)` descarta o resíduo de ponto
 * flutuante antes do arredondamento (2.5 * 0.82 * 100 = 204.99999999999997).
 */
export function round2(value: number): number {
  return Math.round(Number((value * 100).toPrecision(12))) / 100
}

/**
 * Preço de cada faixa: o `unit_amount` da sobrescrita ou
 * `round2(base * (1 - desconto / 100))`. Faixa com preço >= base não entra.
 * Sobrescritas de faixas que não existem são ignoradas e listadas em `orphaned`.
 */
export function computeTierPrices(
  baseAmount: number,
  tiers: Tier[],
  overrides: TierOverride[]
): { prices: TierPrice[]; orphaned: number[] } {
  const tierMins = new Set(tiers.map((tier) => tier.min_quantity))
  const overrideByTier = new Map(
    overrides.map((o) => [o.tier_min_quantity, Number(o.unit_amount)])
  )

  const prices = [...tiers]
    .sort((a, b) => a.min_quantity - b.min_quantity)
    .map((tier) => ({
      min_quantity: tier.min_quantity,
      max_quantity: tier.max_quantity,
      amount:
        overrideByTier.get(tier.min_quantity) ??
        round2((baseAmount * (100 - tier.discount_percent)) / 100),
    }))
    .filter((price) => price.amount > 0 && price.amount < baseAmount)

  const orphaned = overrides
    .map((o) => o.tier_min_quantity)
    .filter((min) => !tierMins.has(min))
    .sort((a, b) => a - b)

  return { prices, orphaned }
}
