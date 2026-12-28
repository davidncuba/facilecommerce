import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { WHOLESALE_MODULE } from "../../../modules/wholesale"
import WholesaleModuleService from "../../../modules/wholesale/service"
import type { Tier } from "../../../modules/wholesale/validation"

/** Apaga todas as faixas. A compensação as recria. */
export const deleteWholesaleTiersStep = createStep(
  "delete-wholesale-tiers",
  async (_: void, { container }) => {
    const service = container.resolve<WholesaleModuleService>(WHOLESALE_MODULE)
    const previous = (
      await service.listWholesaleTiers({}, { take: null })
    ).map((tier) => ({
      id: tier.id,
      min_quantity: tier.min_quantity,
      max_quantity: tier.max_quantity,
      discount_percent: tier.discount_percent,
    }))
    if (previous.length) {
      await service.deleteWholesaleTiers(previous.map((tier) => tier.id))
    }
    return new StepResponse(void 0, previous)
  },
  async (previous, { container }) => {
    if (previous?.length) {
      await container
        .resolve<WholesaleModuleService>(WHOLESALE_MODULE)
        .createWholesaleTiers(previous)
    }
  }
)

/** Cria as faixas. A compensação apaga as criadas. */
export const createWholesaleTiersStep = createStep(
  "create-wholesale-tiers",
  async (tiers: Tier[], { container }) => {
    const service = container.resolve<WholesaleModuleService>(WHOLESALE_MODULE)
    const created = tiers.length
      ? await service.createWholesaleTiers(tiers)
      : []
    return new StepResponse(
      void 0,
      created.map((tier) => tier.id)
    )
  },
  async (ids, { container }) => {
    if (ids?.length) {
      await container
        .resolve<WholesaleModuleService>(WHOLESALE_MODULE)
        .deleteWholesaleTiers(ids)
    }
  }
)
