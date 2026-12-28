import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  acquireLockStep,
  emitEventStep,
  releaseLockStep,
} from "@medusajs/medusa/core-flows"
import {
  planWholesalePricesStep,
  RecalculateWholesalePricesInput,
} from "./steps/plan-wholesale-prices"
import {
  addWholesaleTierPricesStep,
  removeWholesaleTierPricesStep,
} from "./steps/replace-tier-prices"

export type { RecalculateWholesalePricesInput }

/** Emitido ao fim de cada execução, com as variantes que mudaram. */
export const WHOLESALE_PRICES_RECALCULATED = "wholesale.prices_recalculated"

const LOCK_KEY = "wholesale:recalculate"

/**
 * Recalcula os preços de faixa (`min_quantity` > 1) na moeda da loja, a partir
 * do preço base, das faixas e das sobrescritas. Sem `variant_ids`, recalcula
 * todas as variantes. Com `features.wholesale = false`, só apaga. Preços de
 * price list e de outras moedas não são tocados.
 */
export const recalculateWholesalePricesWorkflow = createWorkflow(
  "recalculate-wholesale-prices",
  function (input: RecalculateWholesalePricesInput) {
    // Uma execução por vez: duas leituras simultâneas do mesmo price set
    // gravariam as faixas em dobro. Vale também dentro de outro workflow
    // (`executeOnSubWorkflow`), porque nenhum workflow pai segura esta chave.
    acquireLockStep({
      key: LOCK_KEY,
      timeout: 60,
      ttl: 120,
      executeOnSubWorkflow: true,
    })

    const changes = planWholesalePricesStep(input)
    removeWholesaleTierPricesStep(changes)
    addWholesaleTierPricesStep(changes)

    releaseLockStep({ key: LOCK_KEY, executeOnSubWorkflow: true })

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
