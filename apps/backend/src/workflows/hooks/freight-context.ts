import { StepResponse } from "@medusajs/framework/workflows-sdk"
import type { MedusaContainer } from "@medusajs/framework/types"
import {
  calculateShippingOptionsPricesWorkflow,
  listShippingOptionsForCartWithPricingWorkflow,
} from "@medusajs/medusa/core-flows"
import { loadFreightContext } from "../../lib/shipping/load-freight-context"

// Cada hook aceita um único handler. O que este devolve chega ao provider em
// `context.melhorenvio`, na lista, no cálculo, na inclusão do método de entrega
// e no recálculo do carrinho.
async function freightContext(
  { input }: { input: { cart_id: string } },
  { container }: { container: MedusaContainer }
) {
  const freight = await loadFreightContext(container, input.cart_id)
  return new StepResponse(freight ? { melhorenvio: freight.context } : {})
}

calculateShippingOptionsPricesWorkflow.hooks.setCalculatedShippingPricingContext(
  freightContext
)
listShippingOptionsForCartWithPricingWorkflow.hooks.setCalculatedShippingPricingContext(
  freightContext
)
