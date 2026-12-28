import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { emitEventStep } from "@medusajs/medusa/core-flows"
import {
  planWholesalePricesStep,
  RecalculateWholesalePricesInput,
} from "./steps/plan-wholesale-prices"
import {
  addWholesaleTierPricesStep,
  removeWholesaleTierPricesStep,
} from "./steps/replace-tier-prices"
import {
  acquireWholesaleLocksStep,
  releaseWholesaleLocksStep,
  resolveWholesaleTargetsStep,
} from "./steps/wholesale-locks"
import { RECALCULATE_WHOLESALE_PRICES_WORKFLOW } from "./workflow-ids"

export type { RecalculateWholesalePricesInput }

/** Emitido ao fim de cada execução, com as variantes que mudaram. */
export const WHOLESALE_PRICES_RECALCULATED = "wholesale.prices_recalculated"

/**
 * Recalcula os preços de faixa (`min_quantity` > 1) na moeda da loja, a partir
 * do preço base, das faixas e das sobrescritas. Sem `variant_ids`, recalcula
 * todas as variantes. Com `features.wholesale = false`, só apaga. Preços de
 * price list e de outras moedas não são tocados.
 */
export const recalculateWholesalePricesWorkflow = createWorkflow(
  RECALCULATE_WHOLESALE_PRICES_WORKFLOW,
  function (input: RecalculateWholesalePricesInput) {
    // Uma trava por variante: duas execuções sobre a mesma variante leriam o
    // mesmo price set e gravariam as faixas em dobro. A execução completa trava
    // todas as variantes. Vale também dentro de outro workflow.
    const variantIds = resolveWholesaleTargetsStep(input)
    const lock = acquireWholesaleLocksStep(variantIds)

    // Plano e gravação não são atômicos em relação ao admin: uma mudança de
    // preço entre os dois é gravada pelo core e emite um novo
    // `product-variant.updated`, cujo recálculo (que espera esta trava) corrige
    // as faixas. O resultado é eventualmente consistente.
    const planInput = transform({ variantIds }, ({ variantIds }) => ({
      variant_ids: variantIds,
    }))
    const changes = planWholesalePricesStep(planInput)
    removeWholesaleTierPricesStep(changes)
    addWholesaleTierPricesStep(changes)

    releaseWholesaleLocksStep(lock)

    const result = transform({ changes }, ({ changes }) => ({
      updated: changes.length,
    }))
    const eventData = transform({ changes }, ({ changes }) => ({
      variant_ids: changes.map((change) => change.variant_id),
      updated: changes.length,
    }))
    emitEventStep({ eventName: WHOLESALE_PRICES_RECALCULATED, data: eventData })

    return new WorkflowResponse(result)
  }
)
