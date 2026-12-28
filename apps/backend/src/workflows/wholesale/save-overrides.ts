import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  acquireLockStep,
  releaseLockStep,
} from "@medusajs/medusa/core-flows"
import { recalculateWholesalePricesWorkflow } from "./recalculate-wholesale-prices"
import { WHOLESALE_SAVE_LOCK } from "./save-tiers"
import {
  ApplyToAllInput,
  planApplyToAllStep,
  planSaveOverridesStep,
  SaveOverridesInput,
} from "./steps/plan-override-writes"
import {
  createWholesaleOverridesStep,
  deleteWholesaleOverridesStep,
} from "./steps/write-overrides"

/**
 * Grava as sobrescritas de uma variante e a recalcula. Se o recálculo falhar,
 * as sobrescritas anteriores voltam.
 */
export const saveWholesaleOverridesWorkflow = createWorkflow(
  "save-wholesale-overrides",
  function (input: SaveOverridesInput) {
    acquireLockStep({ key: WHOLESALE_SAVE_LOCK, timeout: 30, ttl: 120 })

    const plan = planSaveOverridesStep(input)
    deleteWholesaleOverridesStep(plan.remove)
    createWholesaleOverridesStep(plan.create)
    const recalculateInput = transform({ plan }, ({ plan }) => ({
      variant_ids: plan.variant_ids,
    }))
    recalculateWholesalePricesWorkflow.runAsStep({ input: recalculateInput })

    releaseLockStep({ key: WHOLESALE_SAVE_LOCK })

    return new WorkflowResponse(void 0)
  }
)

/**
 * Copia as sobrescritas de uma variante para as outras do produto e as
 * recalcula. Devolve as variantes que receberam a cópia.
 */
export const applyWholesaleOverridesToAllWorkflow = createWorkflow(
  "apply-wholesale-overrides-to-all",
  function (input: ApplyToAllInput) {
    acquireLockStep({ key: WHOLESALE_SAVE_LOCK, timeout: 30, ttl: 120 })

    const plan = planApplyToAllStep(input)
    deleteWholesaleOverridesStep(plan.remove)
    createWholesaleOverridesStep(plan.create)
    const result = transform({ plan }, ({ plan }) => ({
      variant_ids: plan.variant_ids,
    }))
    recalculateWholesalePricesWorkflow.runAsStep({ input: result })

    releaseLockStep({ key: WHOLESALE_SAVE_LOCK })

    return new WorkflowResponse(result)
  }
)
