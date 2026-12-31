import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import {
  listOrderEmails,
  loadOrderForEmails,
} from "../../../../../lib/email/order-emails"

/** O endereço do cliente e o estado de cada e-mail do pedido. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const order = await loadOrderForEmails(req.scope, req.params.id)
  const emails = await listOrderEmails(req.scope, order)
  res.json({ email: order.email, emails })
}
