import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { PAYMENT_INCIDENTS_MODULE } from "../../modules/payment-incidents"
import type PaymentIncidentsModuleService from "../../modules/payment-incidents/service"

/**
 * "Marcar como resolvido": grava só `resolved_at`, sem tocar em dinheiro nem no
 * carrinho. Repetir mantém a primeira data; um id que não existe dá 404.
 */
const resolveUnplacedPaymentStep = createStep(
  "resolve-unplaced-payment",
  async (id: string, { container }) => {
    const service = container.resolve<PaymentIncidentsModuleService>(
      PAYMENT_INCIDENTS_MODULE
    )
    const current = await service.retrieveUnplacedPayment(id)
    if (current.resolved_at) {
      return new StepResponse(current, null)
    }
    await service.updateUnplacedPayments({ id, resolved_at: new Date() })
    return new StepResponse(await service.retrieveUnplacedPayment(id), id)
  },
  async (id, { container }) => {
    if (!id) {
      return
    }
    await container
      .resolve<PaymentIncidentsModuleService>(PAYMENT_INCIDENTS_MODULE)
      .updateUnplacedPayments({ id, resolved_at: null })
  }
)

export const resolveUnplacedPaymentWorkflow = createWorkflow(
  "resolve-unplaced-payment",
  (id: string) => new WorkflowResponse(resolveUnplacedPaymentStep(id))
)
