import {
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  acquireLockStep,
  releaseLockStep,
} from "@medusajs/medusa/core-flows"
import type { TiersBody } from "../../modules/wholesale/validation"
import { recalculateWholesalePricesWorkflow } from "./recalculate-wholesale-prices"
import { findGhostOverridesStep } from "./steps/plan-override-writes"
import { deleteWholesaleOverridesStep } from "./steps/write-overrides"
import {
  createWholesaleTiersStep,
  deleteWholesaleTiersStep,
} from "./steps/write-tiers"

/** Trava das gravações do admin de atacado (faixas e sobrescritas). */
export const WHOLESALE_SAVE_LOCK = "wholesale:save"

/**
 * Substitui as faixas da loja e recalcula todas as variantes. Se o recálculo
 * falhar, as faixas anteriores voltam: não fica faixa salva com preço antigo.
 */
export const saveWholesaleTiersWorkflow = createWorkflow(
  "save-wholesale-tiers",
  function (input: TiersBody) {
    acquireLockStep({ key: WHOLESALE_SAVE_LOCK, timeout: 30, ttl: 120 })

    deleteWholesaleTiersStep()
    createWholesaleTiersStep(input.tiers)
    const ghosts = findGhostOverridesStep()
    deleteWholesaleOverridesStep(ghosts)
    recalculateWholesalePricesWorkflow.runAsStep({ input: {} })

    releaseLockStep({ key: WHOLESALE_SAVE_LOCK })

    return new WorkflowResponse(void 0)
  }
)
