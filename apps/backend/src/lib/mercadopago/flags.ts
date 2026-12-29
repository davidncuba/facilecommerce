import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { PAYMENT_INCIDENTS_MODULE } from "../../modules/payment-incidents"
import type PaymentIncidentsModuleService from "../../modules/payment-incidents/service"

export type PaymentFlag = {
  type:
    | "acima_do_estoque"
    | "total_divergente"
    | "pagamento_em_dobro"
    | "reembolso_no_mp"
    | "contestacao"
  mp_order_id: string
  detail: Record<string, unknown>
  at: string
}

export type UnplacedPayment = {
  mp_order_id: string
  cart_id: string
  /** Valor-base pago, em reais. */
  amount: number
  reason: string
}

/** Rótulos do admin, exatos. */
export const PAYMENT_FLAG_LABELS: Record<PaymentFlag["type"], string> = {
  acima_do_estoque: "Acima do estoque — produzir",
  total_divergente: "Total divergente",
  pagamento_em_dobro: "Pagamento em dobro",
  reembolso_no_mp: "Reembolso feito no Mercado Pago",
  contestacao: "Contestação no cartão",
}

/** O que a loja mostra para um carrinho pago que não virou pedido. */
export const RECEBIDO =
  "Recebemos seu pagamento, vamos entrar em contato para confirmar o pedido."

/**
 * `cart.metadata.payment_received`: o carrinho foi pago e não virou pedido.
 * Volta a `null` quando o pedido nasce depois.
 */
export type PaymentReceived = { mp_order_id: string; at: string }

type Metadata = Record<string, unknown>

const flagKey = (flag: Pick<PaymentFlag, "type" | "mp_order_id" | "detail">) =>
  `${flag.type}|${flag.mp_order_id}|${JSON.stringify(flag.detail)}`

/**
 * Grava a marca em `order.metadata.payment_flags`. A mesma marca (tipo, Order
 * do MP e detalhe) entra uma vez só, mesmo com o webhook repetido. Quem chama
 * está na trava do carrinho do pedido.
 */
export async function addPaymentFlag(
  container: MedusaContainer,
  orderId: string,
  flag: PaymentFlag
): Promise<void> {
  const orders = container.resolve(Modules.ORDER)
  const order = await orders.retrieveOrder(orderId, { select: ["id", "metadata"] })
  const metadata: Metadata = { ...(order.metadata ?? {}) }
  const flags = Array.isArray(metadata.payment_flags)
    ? (metadata.payment_flags as PaymentFlag[])
    : []
  const key = flagKey(flag)
  if (flags.some((existing) => flagKey(existing) === key)) {
    return
  }
  await orders.updateOrders(orderId, {
    metadata: { ...metadata, payment_flags: [...flags, flag] },
  })
  container
    .resolve(ContainerRegistrationKeys.LOGGER)
    .warn(
      `Mercado Pago: pedido ${orderId} marcado "${PAYMENT_FLAG_LABELS[flag.type]}" (Order ${flag.mp_order_id})`
    )
}

const incidents = (container: MedusaContainer) =>
  container.resolve<PaymentIncidentsModuleService>(PAYMENT_INCIDENTS_MODULE)

async function cartMetadata(
  container: MedusaContainer,
  cartId: string
): Promise<Metadata> {
  const cart = await container
    .resolve(Modules.CART)
    .retrieveCart(cartId, { select: ["id", "metadata"] })
  return { ...(cart.metadata ?? {}) }
}

/**
 * "Pagamentos sem pedido": uma linha por Order do MP, e o carrinho ganha
 * `metadata.payment_received` (a loja mostra `RECEBIDO` e não aceita outro
 * pagamento). Repetir não duplica nem troca a primeira marca.
 */
export async function addUnplacedPayment(
  container: MedusaContainer,
  input: UnplacedPayment
): Promise<void> {
  await incidents(container).recordUnplacedPayment(input)
  const metadata = await cartMetadata(container, input.cart_id)
  if (metadata.payment_received) {
    return
  }
  const received: PaymentReceived = {
    mp_order_id: input.mp_order_id,
    at: new Date().toISOString(),
  }
  await container.resolve(Modules.CART).updateCarts(input.cart_id, {
    metadata: { ...metadata, payment_received: received },
  })
}

/**
 * O pedido do carrinho nasceu (nova tentativa ou webhook repetido): os
 * incidentes abertos dele se resolvem e o bloqueio do carrinho sai.
 */
export async function settleUnplacedPayments(
  container: MedusaContainer,
  cartId: string
): Promise<void> {
  const resolved = await incidents(container).resolveUnplacedPaymentsOfCart(cartId)
  const metadata = await cartMetadata(container, cartId)
  if (metadata.payment_received) {
    // O módulo do carrinho mescla o `metadata`: a chave não some, fica `null`.
    await container
      .resolve(Modules.CART)
      .updateCarts(cartId, { metadata: { payment_received: null } })
  }
  if (resolved.length) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .info(
        `Mercado Pago: o carrinho ${cartId} virou pedido; ${resolved.length} pagamento(s) sem pedido resolvido(s)`
      )
  }
}
