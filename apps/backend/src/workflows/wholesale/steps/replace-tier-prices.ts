import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { Modules } from "@medusajs/framework/utils"
import type { IPricingModuleService } from "@medusajs/framework/types"
import { TierPriceChange, TierPriceSnapshot } from "./plan-wholesale-prices"

// Os dois passos usam `removePrices` e `addPrices` do módulo de pricing, que
// mexem só nos preços indicados. Não passam pelos workflows de variante, então
// não emitem `product-variant.updated` (o gatilho do recálculo): sem laço.

const restore = async (
  pricing: IPricingModuleService,
  priceSetId: string,
  prices: TierPriceSnapshot[]
) =>
  pricing.addPrices({
    priceSetId,
    prices: prices.map((price) => ({
      currency_code: price.currency_code,
      amount: price.amount,
      min_quantity: price.min_quantity,
      max_quantity: price.max_quantity,
      rules: price.rules,
    })),
  })

/** Apaga os preços de faixa atuais. A compensação os recria. */
export const removeWholesaleTierPricesStep = createStep(
  "remove-wholesale-tier-prices",
  async (changes: TierPriceChange[], { container }) => {
    const pricing = container.resolve(Modules.PRICING)
    const ids = changes.flatMap((change) => change.remove.map((price) => price.id))
    if (ids.length) {
      await pricing.removePrices(ids)
    }
    return new StepResponse(void 0, changes)
  },
  async (changes, { container }) => {
    const pricing = container.resolve(Modules.PRICING)
    for (const change of changes ?? []) {
      if (change.remove.length) {
        await restore(pricing, change.price_set_id, change.remove)
      }
    }
  }
)

/** Cria os preços de faixa calculados. A compensação apaga os criados. */
export const addWholesaleTierPricesStep = createStep(
  "add-wholesale-tier-prices",
  async (changes: TierPriceChange[], { container }) => {
    const pricing = container.resolve(Modules.PRICING)
    const toAdd = changes.filter((change) => change.add.length)
    if (!toAdd.length) {
      return new StepResponse(void 0, [] as string[])
    }

    const before = new Set(
      (
        await pricing.listPrices(
          { price_set_id: toAdd.map((change) => change.price_set_id) },
          { take: null, select: ["id"] }
        )
      ).map((price) => price.id)
    )
    await pricing.addPrices(
      toAdd.map((change) => ({
        priceSetId: change.price_set_id,
        prices: change.add.map((price) => ({
          currency_code: change.currency_code,
          amount: price.amount,
          min_quantity: price.min_quantity,
          max_quantity: price.max_quantity,
        })),
      }))
    )
    const created = (
      await pricing.listPrices(
        { price_set_id: toAdd.map((change) => change.price_set_id) },
        { take: null, select: ["id"] }
      )
    )
      .map((price) => price.id)
      .filter((id) => !before.has(id))

    return new StepResponse(void 0, created)
  },
  async (created, { container }) => {
    if (created?.length) {
      await container.resolve(Modules.PRICING).removePrices(created)
    }
  }
)
