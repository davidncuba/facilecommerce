import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { PAYMENT_INCIDENTS_MODULE } from "../../../modules/payment-incidents"
import type PaymentIncidentsModuleService from "../../../modules/payment-incidents/service"

/** Por quanto tempo um incidente resolvido continua na lista. */
const RESOLVED_WINDOW_MS = 30 * 24 * 60 * 60 * 1000

/** Os abertos primeiro, depois os resolvidos nos últimos 30 dias. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const service = req.scope.resolve<PaymentIncidentsModuleService>(
    PAYMENT_INCIDENTS_MODULE
  )
  // `take: null` tira o limite padrão: nenhum aberto pode ficar escondido.
  const open = await service.listUnplacedPayments(
    { resolved_at: null },
    { take: null, order: { created_at: "DESC" } }
  )
  const resolved = await service.listUnplacedPayments(
    { resolved_at: { $gte: new Date(Date.now() - RESOLVED_WINDOW_MS) } },
    { take: null, order: { resolved_at: "DESC" } }
  )
  res.json({ unplaced_payments: [...open, ...resolved] })
}
