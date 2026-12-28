import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { computeTierPrices, TierPrice } from "../../../lib/wholesale/compute"
import {
  findBase,
  isTierPrice,
  listStorePrices,
  quantity,
} from "../../../lib/wholesale/load"
import { loadCurrentStoreProfile } from "../../../lib/store-profile"
import { WHOLESALE_MODULE } from "../../../modules/wholesale"
import WholesaleModuleService from "../../../modules/wholesale/service"

export type RecalculateWholesalePricesInput = { variant_ids?: string[] }

/** Dados de um preço de faixa, suficientes para recriá-lo. */
export type TierPriceSnapshot = {
  id: string
  currency_code: string
  amount: number
  min_quantity: number
  max_quantity: number | null
  rules: Record<string, string>
}

/** Troca dos preços de faixa de um price set. */
export type TierPriceChange = {
  variant_id: string
  price_set_id: string
  currency_code: string
  remove: TierPriceSnapshot[]
  add: TierPrice[]
}

const key = (price: Pick<TierPrice, "min_quantity" | "max_quantity" | "amount">) =>
  `${price.min_quantity}|${price.max_quantity ?? ""}|${Number(price.amount)}`

const sameTiers = (current: TierPriceSnapshot[], desired: TierPrice[]) => {
  if (current.some((price) => Object.keys(price.rules).length)) {
    return false
  }
  const a = current.map(key).sort()
  const b = desired.map(key).sort()
  return a.length === b.length && a.every((value, index) => value === b[index])
}

/**
 * Calcula, por variante, os preços de faixa que precisam mudar. Variantes já
 * corretas ficam de fora: recalcular de novo não grava nada.
 */
export const planWholesalePricesStep = createStep(
  "plan-wholesale-prices",
  async (input: RecalculateWholesalePricesInput, { container }) => {
    const profile = loadCurrentStoreProfile()
    const currency = profile.currency
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const wholesale = container.resolve<WholesaleModuleService>(WHOLESALE_MODULE)

    if (input.variant_ids && !input.variant_ids.length) {
      return new StepResponse([] as TierPriceChange[])
    }
    const { data: variants } = await query.graph({
      entity: "product_variant",
      fields: ["id", "price_set.id"],
      filters: input.variant_ids ? { id: input.variant_ids } : {},
    })
    const priced = variants.filter((variant) => variant.price_set?.id)
    if (!priced.length) {
      return new StepResponse([] as TierPriceChange[])
    }

    const [prices, tiers, overrides] = await Promise.all([
      listStorePrices(
        container,
        priced.map((variant) => variant.price_set!.id),
        currency
      ),
      profile.features.wholesale
        ? wholesale.listWholesaleTiers({}, { take: null })
        : Promise.resolve([]),
      profile.features.wholesale
        ? wholesale.listWholesaleOverrides(
            { variant_id: priced.map((variant) => variant.id) },
            { take: null }
          )
        : Promise.resolve([]),
    ])

    const changes: TierPriceChange[] = []
    for (const variant of priced) {
      const priceSetId = variant.price_set!.id
      // A listagem vem filtrada pela moeda, mas a regra não pode depender disso.
      const own = prices.filter(
        (price) =>
          price.price_set_id === priceSetId && price.currency_code === currency
      )
      const current: TierPriceSnapshot[] = own.filter(isTierPrice).map((price) => ({
        id: price.id,
        currency_code: price.currency_code!,
        amount: Number(price.amount),
        min_quantity: quantity(price.min_quantity)!,
        max_quantity: quantity(price.max_quantity),
        rules: Object.fromEntries(
          (price.price_rules ?? []).map((rule) => [rule.attribute, rule.value])
        ),
      }))

      const base = findBase(own)
      const desired =
        base && tiers.length
          ? computeTierPrices(
              Number(base.amount),
              tiers,
              overrides
                .filter((o) => o.variant_id === variant.id)
                .map((o) => ({
                  tier_min_quantity: o.tier_min_quantity,
                  unit_amount: Number(o.unit_amount),
                }))
            ).prices
          : []

      if (!sameTiers(current, desired)) {
        changes.push({
          variant_id: variant.id,
          price_set_id: priceSetId,
          currency_code: currency,
          remove: current,
          add: desired,
        })
      }
    }

    return new StepResponse(changes)
  }
)
