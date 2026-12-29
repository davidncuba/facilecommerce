import type { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import {
  capturePaymentWorkflow,
  completeCartWorkflow,
  createPaymentSessionsWorkflow,
} from "@medusajs/medusa/core-flows"
import { MERCADOPAGO_PROVIDER_ID } from "../../modules/mercadopago-payment"
import { validateEnv } from "../config/env"
import { adoptionToken } from "./adoption"
import { createMercadoPagoClient, MercadoPagoError } from "./client"
import {
  isApproved,
  paidBaseCents,
  refundedState,
  sessionStatusFor,
} from "./order-state"
import type { MpOrder } from "./types"

export type ReconcileOutcome = {
  kind:
    | "waiting"
    | "ignored"
    | "placed"
    | "already_placed"
    | "double_payment"
    | "unplaced"
    | "refund_noted"
  order_id?: string
}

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

/**
 * Ponto de extensão: grava a marca no pedido.
 * TODO(Task 4): guardar em `order.metadata.payment_flags`, sem duplicar.
 */
export async function notePaymentFlag(
  _container: MedusaContainer,
  _orderId: string,
  _flag: PaymentFlag
): Promise<void> {}

/**
 * Ponto de extensão: um pagamento aprovado que não virou pedido.
 * TODO(Task 4): registrar em "Pagamentos sem pedido" e marcar o carrinho.
 */
export async function recordUnplaced(
  _container: MedusaContainer,
  _input: UnplacedPayment
): Promise<void> {}

const LOCK_TIMEOUT_SECONDS = 30

/** Sessões que o `completeCartWorkflow` ainda aceita processar. */
const LIVE_SESSION_STATUSES = ["pending", "requires_more", "authorized"]

type CartPayment = {
  id: string
  data?: Record<string, unknown> | null
  captured_at?: unknown
  canceled_at?: unknown
}

type CartSession = {
  id: string
  provider_id: string
  status: string
  data?: Record<string, unknown> | null
  payment?: { id: string; canceled_at?: unknown } | null
}

type ReconcileCart = {
  id: string
  email?: string | null
  completed_at?: unknown
  payment_collection?: {
    id: string
    payment_sessions?: CartSession[]
    payments?: CartPayment[]
  } | null
}

/** Sem resposta do MP, ou limite de chamadas: vale tentar de novo depois. */
export const isRetryableMercadoPagoError = (error: unknown) =>
  error instanceof MercadoPagoError && (error.transient || error.status === 429)

const reason = (error: unknown) =>
  (error as { message?: string })?.message ?? String(error)

async function loadCart(
  container: MedusaContainer,
  cartId: string
): Promise<ReconcileCart | undefined> {
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "cart",
    fields: [
      "id",
      "email",
      "completed_at",
      "payment_collection.id",
      "payment_collection.payment_sessions.id",
      "payment_collection.payment_sessions.provider_id",
      "payment_collection.payment_sessions.status",
      "payment_collection.payment_sessions.data",
      "payment_collection.payment_sessions.payment.id",
      "payment_collection.payment_sessions.payment.canceled_at",
      "payment_collection.payments.id",
      "payment_collection.payments.data",
      "payment_collection.payments.canceled_at",
    ],
    filters: { id: cartId },
  })
  return data[0] as ReconcileCart | undefined
}

export async function placedOrderId(
  container: MedusaContainer,
  cartId: string
): Promise<string | undefined> {
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "order_cart",
    fields: ["order_id"],
    filters: { cart_id: cartId },
  })
  return (data[0] as { order_id?: string } | undefined)?.order_id
}

/** O pedido do carrinho foi pago por esta Order (o Payment veio da sessão dela). */
const paidBy = (cart: ReconcileCart, mpOrderId: string) =>
  (cart.payment_collection?.payments ?? []).some(
    (payment) => !payment.canceled_at && payment.data?.mp_order_id === mpOrderId
  )

/**
 * Sessão desta Order que a conclusão ainda pode usar. Depois de uma conclusão
 * que falhou após a autorização, o Payment fica cancelado e a sessão não serve.
 */
const usableSession = (cart: ReconcileCart, mpOrderId: string) =>
  (cart.payment_collection?.payment_sessions ?? []).find(
    (session) =>
      session.provider_id === MERCADOPAGO_PROVIDER_ID &&
      session.data?.mp_order_id === mpOrderId &&
      LIVE_SESSION_STATUSES.includes(session.status) &&
      !session.payment?.canceled_at
  )

/**
 * Registra a captura no Medusa (o provider não chama o MP), para que cancelar
 * o pedido no admin estorne. Uma falha aqui não desfaz o pedido: a próxima
 * reconciliação tenta de novo.
 */
async function ensureCaptured(
  container: MedusaContainer,
  orderId: string,
  mpOrderId: string
): Promise<void> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  try {
    const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "order",
      fields: [
        "payment_collections.payments.id",
        "payment_collections.payments.data",
        "payment_collections.payments.captured_at",
        "payment_collections.payments.canceled_at",
      ],
      filters: { id: orderId },
    })
    const order = data[0] as
      | { payment_collections?: { payments?: CartPayment[] }[] }
      | undefined
    const pending = (order?.payment_collections ?? [])
      .flatMap((collection) => collection.payments ?? [])
      .filter(
        (payment) =>
          !payment.captured_at &&
          !payment.canceled_at &&
          payment.data?.mp_order_id === mpOrderId
      )
    for (const payment of pending) {
      await capturePaymentWorkflow(container).run({
        input: { payment_id: payment.id },
      })
    }
  } catch (error) {
    logger.error(
      `Mercado Pago: falha ao registrar a captura do pedido ${orderId}: ${reason(error)}`
    )
  }
}

async function reconcileLocked(
  container: MedusaContainer,
  order: MpOrder,
  cartId: string,
  webhookSecret: string
): Promise<ReconcileOutcome> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const mpOrderId = order.id
  const cart = await loadCart(container, cartId)
  if (!cart) {
    logger.warn(
      `Mercado Pago: a Order ${mpOrderId} aponta para um carrinho que não existe; nada feito`
    )
    return { kind: "ignored" }
  }
  const orderId = await placedOrderId(container, cartId)
  const at = new Date().toISOString()

  // Reembolso ou contestação só viram marca no pedido; nada é devolvido aqui.
  const refunded = refundedState(order)
  if (refunded) {
    if (orderId) {
      await notePaymentFlag(container, orderId, {
        type: refunded === "charged_back" ? "contestacao" : "reembolso_no_mp",
        mp_order_id: mpOrderId,
        detail: { status: refunded },
        at,
      })
    }
    return { kind: "refund_noted", order_id: orderId }
  }

  if (!isApproved(order)) {
    return {
      kind: sessionStatusFor(order) === "pending" ? "waiting" : "ignored",
      order_id: orderId,
    }
  }

  if (orderId) {
    if (paidBy(cart, mpOrderId)) {
      await ensureCaptured(container, orderId, mpOrderId)
      return { kind: "already_placed", order_id: orderId }
    }
    // Outra Order já pagou este carrinho. O dono decide o que estornar.
    await notePaymentFlag(container, orderId, {
      type: "pagamento_em_dobro",
      mp_order_id: mpOrderId,
      detail: {},
      at,
    })
    return { kind: "double_payment", order_id: orderId }
  }

  let placedId: string
  try {
    if (!usableSession(cart, mpOrderId)) {
      const collectionId = cart.payment_collection?.id
      if (!collectionId) {
        throw new MedusaError(
          MedusaError.Types.UNEXPECTED_STATE,
          "carrinho sem coleção de pagamento"
        )
      }
      // Adota a Order numa sessão nova (a anterior, se houver, é apagada).
      await createPaymentSessionsWorkflow(container).run({
        input: {
          payment_collection_id: collectionId,
          provider_id: MERCADOPAGO_PROVIDER_ID,
          data: {
            mp_order_id: mpOrderId,
            email: cart.email ?? undefined,
            cart_id: cartId,
            adopt_token: adoptionToken(webhookSecret, mpOrderId, cartId),
          },
        },
      })
    }
    const { result } = await completeCartWorkflow(container).run({
      input: { id: cartId },
    })
    placedId = result.id
  } catch (error) {
    // Sem resposta do MP: a próxima tentativa decide, sem registrar incidente.
    if (isRetryableMercadoPagoError(error)) {
      throw error
    }
    logger.error(
      `Mercado Pago: a Order ${mpOrderId} foi paga e o carrinho ${cartId} não virou pedido: ${reason(error)}`
    )
    await recordUnplaced(container, {
      mp_order_id: mpOrderId,
      cart_id: cartId,
      amount: paidBaseCents(order) / 100,
      reason: reason(error),
    })
    return { kind: "unplaced" }
  }

  await ensureCaptured(container, placedId, mpOrderId)
  return { kind: "placed", order_id: placedId }
}

/**
 * Decide pelo estado da Order na API do MP (nunca pelo webhook nem pelo
 * navegador) e, se aprovada, conclui o carrinho dela. Nunca estorna nem
 * cancela. Com `expectedCartId`, só age se a Order for desse carrinho.
 * Lança nos erros transitórios do MP, para quem chamou tentar de novo.
 */
export async function reconcileMercadoPagoOrder(
  container: MedusaContainer,
  mpOrderId: string,
  expectedCartId?: string
): Promise<ReconcileOutcome> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const config = validateEnv(process.env).mercadopago
  if (!config) {
    logger.warn("Mercado Pago não configurado: reconciliação ignorada")
    return { kind: "ignored" }
  }
  const client = createMercadoPagoClient({
    accessToken: config.accessToken,
    baseUrl: config.apiUrl,
  })
  const order = await client.getOrder(mpOrderId)
  const cartId = order.external_reference
  if (!cartId || order.id !== mpOrderId) {
    logger.warn(`Mercado Pago: a Order ${mpOrderId} não tem carrinho; nada feito`)
    return { kind: "ignored" }
  }
  if (expectedCartId && cartId !== expectedCartId) {
    logger.warn(
      `Mercado Pago: a Order ${mpOrderId} não é do carrinho ${expectedCartId}; nada feito`
    )
    return { kind: "ignored" }
  }

  // Não é a chave do carrinho: o `completeCartWorkflow` já trava por ela.
  return await container
    .resolve(Modules.LOCKING)
    .execute(
      `mercadopago:${cartId}`,
      () => reconcileLocked(container, order, cartId, config.webhookSecret),
      { timeout: LOCK_TIMEOUT_SECONDS }
    )
}
