import { MedusaService } from "@medusajs/framework/utils"
import BackorderHold from "./models/backorder-hold"
import MercadoPagoOrderRef from "./models/mercadopago-order-ref"
import UnplacedPayment from "./models/unplaced-payment"

export type UnplacedPaymentInput = {
  mp_order_id: string
  cart_id: string
  amount: number
  reason: string
}

export type OrderRefInput = { mp_order_id: string; cart_id: string }

export type ScanWindow = {
  /** Por quanto tempo, desde o registro, a Order é lida pelo job. */
  windowMs: number
  limit: number
  now?: Date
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
  MercadoPagoOrderRef,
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

  /**
   * O pedido nasceu pago por esta Order: só o incidente dela se resolve. Os
   * de outras Orders do mesmo carrinho ficam para quem chamou decidir.
   */
  async resolveUnplacedPayment(mpOrderId: string) {
    const open = await this.listUnplacedPayments({
      mp_order_id: mpOrderId,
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

  async listOpenUnplacedPaymentsOfCart(cartId: string) {
    return await this.listUnplacedPayments({ cart_id: cartId, resolved_at: null })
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

  /**
   * Grava a Order de cada sessão do MP uma vez só. Duas gravações ao mesmo
   * tempo podem bater no índice único: quem chama registra o erro e segue.
   */
  async recordMercadoPagoOrderRefs(rows: OrderRefInput[]) {
    const unique = [...new Map(rows.map((row) => [row.mp_order_id, row])).values()]
    if (!unique.length) {
      return []
    }
    const existing = await this.listMercadoPagoOrderRefs(
      { mp_order_id: unique.map((row) => row.mp_order_id) },
      { select: ["id", "mp_order_id"] }
    )
    const known = new Set(existing.map((row) => row.mp_order_id))
    const missing = unique.filter((row) => !known.has(row.mp_order_id))
    return missing.length ? await this.createMercadoPagoOrderRefs(missing) : []
  }

  /**
   * Orders registradas dentro da janela e ainda sem destino: primeiro as que o
   * job nunca leu (as mais novas antes), depois as lidas há mais tempo.
   */
  async listScannableMercadoPagoOrderRefs({ windowMs, limit, now = new Date() }: ScanWindow) {
    const filters = {
      resolved_at: null,
      created_at: { $gte: new Date(now.getTime() - windowMs) },
    }
    const fresh = await this.listMercadoPagoOrderRefs(
      { ...filters, checked_at: null },
      { take: limit, order: { created_at: "DESC" } }
    )
    if (fresh.length >= limit) {
      return fresh
    }
    const checked = await this.listMercadoPagoOrderRefs(
      { ...filters, checked_at: { $ne: null } },
      { take: limit - fresh.length, order: { checked_at: "ASC" } }
    )
    return [...fresh, ...checked]
  }

  async markMercadoPagoOrderRefsChecked(ids: string[], at = new Date()) {
    if (!ids.length) {
      return []
    }
    return await this.updateMercadoPagoOrderRefs(ids.map((id) => ({ id, checked_at: at })))
  }

  /** A Order já virou pedido, marca ou incidente: o job para de lê-la. */
  async resolveMercadoPagoOrderRefs(mpOrderIds: string[], at = new Date()) {
    if (!mpOrderIds.length) {
      return []
    }
    const open = await this.listMercadoPagoOrderRefs(
      { mp_order_id: mpOrderIds, resolved_at: null },
      { select: ["id"] }
    )
    if (!open.length) {
      return []
    }
    return await this.updateMercadoPagoOrderRefs(
      open.map((row) => ({ id: row.id, resolved_at: at }))
    )
  }
}

export default PaymentIncidentsModuleService
