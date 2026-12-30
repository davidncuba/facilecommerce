import { MedusaService } from "@medusajs/framework/utils"
import BackorderHold from "./models/backorder-hold"
import UnplacedPayment from "./models/unplaced-payment"

export type UnplacedPaymentInput = {
  mp_order_id: string
  cart_id: string
  amount: number
  reason: string
}

export type RetryWindow = {
  /** Intervalo mínimo entre duas tentativas do mesmo incidente. */
  intervalMs: number
  /** Por quanto tempo, desde o registro, o incidente é tentado de novo. */
  windowMs: number
  limit: number
  now?: Date
}

class PaymentIncidentsModuleService extends MedusaService({
  UnplacedPayment,
  BackorderHold,
}) {
  /**
   * Uma linha por Order do MP: repetir devolve a existente sem mudá-la. Quem
   * chama já está na trava do carrinho, então não há corrida pela mesma Order.
   * O registro conta como uma tentativa.
   */
  async recordUnplacedPayment(input: UnplacedPaymentInput) {
    const [existing] = await this.listUnplacedPayments({
      mp_order_id: input.mp_order_id,
    })
    if (existing) {
      return existing
    }
    return await this.createUnplacedPayments({
      ...input,
      last_attempt_at: new Date(),
    })
  }

  /** O pedido do carrinho nasceu: os incidentes abertos dele se resolvem. */
  async resolveUnplacedPaymentsOfCart(cartId: string) {
    const open = await this.listUnplacedPayments({
      cart_id: cartId,
      resolved_at: null,
    })
    if (!open.length) {
      return []
    }
    const resolvedAt = new Date()
    return await this.updateUnplacedPayments(
      open.map((row) => ({ id: row.id, resolved_at: resolvedAt }))
    )
  }

  /**
   * Incidentes abertos que já podem ser tentados de novo: registrados dentro
   * da janela e sem tentativa no último intervalo. Os mais antigos primeiro.
   */
  async listRetryableUnplacedPayments({
    intervalMs,
    windowMs,
    limit,
    now = new Date(),
  }: RetryWindow) {
    const lastBefore = new Date(now.getTime() - intervalMs)
    return await this.listUnplacedPayments(
      {
        resolved_at: null,
        created_at: { $gte: new Date(now.getTime() - windowMs) },
        $or: [{ last_attempt_at: null }, { last_attempt_at: { $lte: lastBefore } }],
      },
      { take: limit, order: { created_at: "ASC" } }
    )
  }

  async markUnplacedPaymentsAttempted(ids: string[], at = new Date()) {
    if (!ids.length) {
      return []
    }
    return await this.updateUnplacedPayments(
      ids.map((id) => ({ id, last_attempt_at: at }))
    )
  }
}

export default PaymentIncidentsModuleService
