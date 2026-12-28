import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { WHOLESALE_MODULE } from "../../../modules/wholesale"
import WholesaleModuleService from "../../../modules/wholesale/service"
import type { OverrideRow } from "../../../lib/wholesale/load"

export type OverrideData = Omit<OverrideRow, "id">

/** Apaga as sobrescritas dadas. A compensação as recria. */
export const deleteWholesaleOverridesStep = createStep(
  "delete-wholesale-overrides",
  async (rows: OverrideRow[], { container }) => {
    if (rows.length) {
      await container
        .resolve<WholesaleModuleService>(WHOLESALE_MODULE)
        .deleteWholesaleOverrides(rows.map((row) => row.id))
    }
    return new StepResponse(void 0, rows)
  },
  async (rows, { container }) => {
    if (rows?.length) {
      await container
        .resolve<WholesaleModuleService>(WHOLESALE_MODULE)
        .createWholesaleOverrides(rows)
    }
  }
)

/** Cria as sobrescritas. A compensação apaga as criadas. */
export const createWholesaleOverridesStep = createStep(
  "create-wholesale-overrides",
  async (data: OverrideData[], { container }) => {
    const service = container.resolve<WholesaleModuleService>(WHOLESALE_MODULE)
    const created = data.length
      ? await service.createWholesaleOverrides(data)
      : []
    return new StepResponse(
      void 0,
      created.map((override) => override.id)
    )
  },
  async (ids, { container }) => {
    if (ids?.length) {
      await container
        .resolve<WholesaleModuleService>(WHOLESALE_MODULE)
        .deleteWholesaleOverrides(ids)
    }
  }
)
