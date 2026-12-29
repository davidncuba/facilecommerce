import { MedusaService } from "@medusajs/framework/utils"
import UnplacedPayment from "./models/unplaced-payment"

export type UnplacedPaymentInput = {
  mp_order_id: string
  cart_id: string
  amount: number
  reason: string
}

class PaymentIncidentsModuleService extends MedusaService({
  UnplacedPayment,
}) {
  /**
   * Uma linha por Order do MP: repetir devolve a existente sem mudá-la. Quem
   * chama já está na trava do carrinho, então não há corrida pela mesma Order.
   */
  async recordUnplacedPayment(input: UnplacedPaymentInput) {
    const [existing] = await this.listUnplacedPayments({
      mp_order_id: input.mp_order_id,
    })
    if (existing) {
      return existing
    }
    return await this.createUnplacedPayments(input)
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
}

export default PaymentIncidentsModuleService
