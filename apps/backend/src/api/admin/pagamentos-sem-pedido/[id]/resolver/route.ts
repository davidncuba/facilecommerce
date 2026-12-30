import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { resolveUnplacedPaymentWorkflow } from "../../../../../workflows/payment-incidents/resolve-unplaced-payment"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { result } = await resolveUnplacedPaymentWorkflow(req.scope).run({
    input: req.params.id,
  })
  res.json({ unplaced_payment: result })
}
