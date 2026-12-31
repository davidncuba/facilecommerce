import { MedusaService } from "@medusajs/framework/utils"
import type { FreeShippingRule } from "../../lib/shipping/free-shipping"
import FreeShippingRuleModel from "./models/free-shipping-rule"

class FreeShippingModuleService extends MedusaService({
  FreeShippingRule: FreeShippingRuleModel,
}) {
  /** A regra da loja, ou null se nunca foi salva. */
  async retrieveRule(): Promise<FreeShippingRule | null> {
    const [rule] = await this.listFreeShippingRules({}, { take: 1 })
    if (!rule) {
      return null
    }
    return {
      enabled: rule.enabled,
      min_subtotal:
        rule.min_subtotal === null ? null : Number(rule.min_subtotal),
      starts_on: rule.starts_on,
      ends_on: rule.ends_on,
      states: rule.states as unknown as string[],
    }
  }
}

export default FreeShippingModuleService
