import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  acquireLockStep,
  releaseLockStep,
} from "@medusajs/medusa/core-flows"
import type { FreeShippingRule } from "../../lib/shipping/free-shipping"
import { FREE_SHIPPING_MODULE } from "../../modules/free-shipping"
import type FreeShippingModuleService from "../../modules/free-shipping/service"

/** Trava da regra: duas gravações juntas não criam dois registros. */
const FREE_SHIPPING_SAVE_LOCK = "free-shipping:save"

type Undo =
  | { created: string }
  | { previous: FreeShippingRule & { id: string } }

/** Os tipos gerados esperam objeto no JSON; a coluna guarda a lista de UFs. */
const toRow = <T extends FreeShippingRule>(rule: T) => ({
  ...rule,
  states: rule.states as unknown as Record<string, unknown>,
})

const upsertFreeShippingRuleStep = createStep(
  "upsert-free-shipping-rule",
  async (input: FreeShippingRule, { container }) => {
    const service =
      container.resolve<FreeShippingModuleService>(FREE_SHIPPING_MODULE)
    const [existing] = await service.listFreeShippingRules({}, { take: 1 })

    if (!existing) {
      const created = await service.createFreeShippingRules(toRow(input))
      return new StepResponse(void 0, { created: created.id } as Undo)
    }

    const previous = {
      id: existing.id,
      ...(await service.retrieveRule())!,
    }
    await service.updateFreeShippingRules(toRow({ id: existing.id, ...input }))
    return new StepResponse(void 0, { previous } as Undo)
  },
  async (undo: Undo | undefined, { container }) => {
    if (!undo) {
      return
    }
    const service =
      container.resolve<FreeShippingModuleService>(FREE_SHIPPING_MODULE)
    if ("created" in undo) {
      await service.deleteFreeShippingRules(undo.created)
    } else {
      await service.updateFreeShippingRules(toRow(undo.previous))
    }
  }
)

/** Cria ou atualiza o único registro da regra de frete grátis. */
export const saveFreeShippingRuleWorkflow = createWorkflow(
  "save-free-shipping-rule",
  function (input: FreeShippingRule) {
    acquireLockStep({ key: FREE_SHIPPING_SAVE_LOCK, timeout: 10, ttl: 30 })

    upsertFreeShippingRuleStep(input)

    releaseLockStep({ key: FREE_SHIPPING_SAVE_LOCK })

    return new WorkflowResponse(void 0)
  }
)
