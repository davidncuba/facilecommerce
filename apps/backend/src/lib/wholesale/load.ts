import type { MedusaContainer, PriceDTO } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import { WHOLESALE_MODULE } from "../../modules/wholesale"
import WholesaleModuleService from "../../modules/wholesale/service"
import { loadCurrentStoreProfile } from "../store-profile"
import { Tier, TierPrice } from "./compute"

/** Campos que a listagem devolve e o `PriceDTO` não declara. */
export type ListedPrice = PriceDTO & {
  price_set_id?: string
  rules_count?: number
}

export const quantity = (value: unknown): number | null =>
  value === null || value === undefined ? null : Number(value)

/** Preço de faixa: `min_quantity` > 1. O preço base não tem mínimo (ou é 1). */
export const isTierPrice = (price: ListedPrice) =>
  (quantity(price.min_quantity) ?? 0) > 1

/**
 * Base: preço na moeda da loja, sem mínimo, sem regra e fora de price list
 * (a listagem já exclui price lists). Prefere o que também não tem máximo.
 */
export const findBase = (prices: ListedPrice[]) =>
  prices
    .filter((price) => !isTierPrice(price) && !price.rules_count)
    .sort(
      (a, b) =>
        Number(quantity(a.max_quantity) !== null) -
        Number(quantity(b.max_quantity) !== null)
    )[0]

/** Preços dos price sets na moeda dada, fora de price list. */
export async function listStorePrices(
  container: MedusaContainer,
  priceSetIds: string[],
  currency: string
): Promise<ListedPrice[]> {
  if (!priceSetIds.length) {
    return []
  }
  const pricing = container.resolve(Modules.PRICING)
  // `price_list_id: null` (fora de price list) funciona no filtro, mas o tipo
  // só declara listas de ids.
  return pricing.listPrices(
    {
      price_set_id: priceSetIds,
      currency_code: currency,
      price_list_id: null,
    } as unknown as Parameters<typeof pricing.listPrices>[0],
    { take: null, relations: ["price_rules"] }
  )
}

/** As faixas da loja, ordenadas pelo mínimo. */
export async function loadTiers(container: MedusaContainer): Promise<Tier[]> {
  const service = container.resolve<WholesaleModuleService>(WHOLESALE_MODULE)
  const tiers = await service.listWholesaleTiers(
    {},
    { take: null, order: { min_quantity: "ASC" } }
  )
  return tiers.map((tier) => ({
    min_quantity: tier.min_quantity,
    max_quantity: tier.max_quantity,
    discount_percent: tier.discount_percent,
  }))
}

export type OverrideRow = {
  id: string
  variant_id: string
  tier_min_quantity: number
  unit_amount: number
}

export type OverrideVariant = {
  id: string
  title: string
  product_id: string
  product_title: string
}

/**
 * Sobrescritas com a sua variante. O link é somente leitura, sem cascata: as
 * de variante excluída continuam gravadas e saem em `ghosts`.
 */
export async function loadOverrides(
  container: MedusaContainer,
  filters: { variant_id?: string[] } = {}
) {
  const service = container.resolve<WholesaleModuleService>(WHOLESALE_MODULE)
  const rows: OverrideRow[] = (
    await service.listWholesaleOverrides(filters, { take: null })
  ).map((o) => ({
    id: o.id,
    variant_id: o.variant_id,
    tier_min_quantity: o.tier_min_quantity,
    unit_amount: Number(o.unit_amount),
  }))

  const variants = new Map<string, OverrideVariant>()
  if (rows.length) {
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({
      entity: "product_variant",
      fields: ["id", "title", "product.id", "product.title"],
      filters: { id: [...new Set(rows.map((row) => row.variant_id))] },
    })
    for (const variant of data as any[]) {
      if (variant.product) {
        variants.set(variant.id, {
          id: variant.id,
          title: variant.title,
          product_id: variant.product.id,
          product_title: variant.product.title,
        })
      }
    }
  }

  return {
    overrides: rows.filter((row) => variants.has(row.variant_id)),
    ghosts: rows.filter((row) => !variants.has(row.variant_id)),
    variants,
  }
}

const toTierPrice = (price: ListedPrice): TierPrice => ({
  min_quantity: quantity(price.min_quantity)!,
  max_quantity: quantity(price.max_quantity),
  amount: Number(price.amount),
})

/**
 * Preços de faixa gravados (os que o carrinho cobra) e o preço base de cada
 * variante, na moeda da loja. Faixas com regra (região) ficam de fora.
 */
export async function loadVariantPrices(
  container: MedusaContainer,
  variantIds: string[]
) {
  const result = new Map<string, { base?: number; tiers: TierPrice[] }>()
  if (!variantIds.length) {
    return result
  }
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data: variants } = await query.graph({
    entity: "product_variant",
    fields: ["id", "price_set.id"],
    filters: { id: variantIds },
  })
  const prices = await listStorePrices(
    container,
    variants.flatMap((variant) => variant.price_set?.id ?? []),
    loadCurrentStoreProfile().currency
  )
  for (const variant of variants) {
    const own = prices.filter(
      (price) => price.price_set_id === variant.price_set?.id
    )
    const base = findBase(own)
    result.set(variant.id, {
      base: base ? Number(base.amount) : undefined,
      tiers: own
        .filter((price) => isTierPrice(price) && !price.rules_count)
        .map(toTierPrice)
        .sort((a, b) => a.min_quantity - b.min_quantity),
    })
  }
  return result
}

/** Formato de `GET /admin/wholesale/tiers`. */
export async function loadAdminTiers(container: MedusaContainer) {
  const profile = loadCurrentStoreProfile()
  return {
    enabled: profile.features.wholesale,
    currency_code: profile.currency,
    tiers: await loadTiers(container),
  }
}

/** Formato de `GET /admin/wholesale/overrides/:variant_id`. */
export async function loadAdminVariantOverrides(
  container: MedusaContainer,
  variantId: string
) {
  const prices = (await loadVariantPrices(container, [variantId])).get(variantId)
  if (!prices) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Variante ${variantId} não encontrada.`
    )
  }
  const tierMins = new Set(
    (await loadTiers(container)).map((tier) => tier.min_quantity)
  )
  const { overrides } = await loadOverrides(container, {
    variant_id: [variantId],
  })

  return {
    variant_id: variantId,
    overrides: overrides
      .sort((a, b) => a.tier_min_quantity - b.tier_min_quantity)
      .map((o) => {
        const orphaned = !tierMins.has(o.tier_min_quantity)
        return {
          tier_min_quantity: o.tier_min_quantity,
          unit_amount: o.unit_amount,
          orphaned,
          // Faixa existente cujo preço não fica abaixo da base: não é gravada.
          ineffective:
            !orphaned &&
            (prices.base === undefined || o.unit_amount >= prices.base),
        }
      }),
    tier_prices: prices.tiers,
  }
}
