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
import {
  createMercadoPagoClient,
  type MercadoPagoClient,
  MercadoPagoError,
} from "./client"
import {
  addPaymentFlag,
  addUnplacedPayment,
  type PaymentFlag,
  settleUnplacedPayments,
  type UnplacedPayment,
} from "./flags"
import {
  isApproved,
  paidBaseCents,
  refundedCents,
  refundedState,
  sessionStatusFor,
  toCents,
} from "./order-state"
import {
  completeDespiteStock,
  findNegativeStock,
  type OverStockItem,
  reconcileLockKey,
} from "./over-stock"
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

export type { PaymentFlag, UnplacedPayment } from "./flags"

/** Grava a marca no pedido (`order.metadata.payment_flags`), sem duplicar. */
export async function notePaymentFlag(
  container: MedusaContainer,
  orderId: string,
  flag: PaymentFlag
): Promise<void> {
  await addPaymentFlag(container, orderId, flag)
}

/**
 * Um pagamento aprovado que não virou pedido: entra em "Pagamentos sem
 * pedido" e o carrinho ganha `metadata.payment_received`.
 */
export async function recordUnplaced(
  container: MedusaContainer,
  input: UnplacedPayment
): Promise<void> {
  await addUnplacedPayment(container, input)
}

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
  total?: unknown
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
      "total",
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

/**
 * Marcas do pedido recém-criado. Uma falha aqui não desfaz o pedido: fica no
 * log, com a marca, para o dono.
 */
async function flagPlacedOrder(
  container: MedusaContainer,
  orderId: string,
  flags: PaymentFlag[]
): Promise<void> {
  for (const flag of flags) {
    try {
      await notePaymentFlag(container, orderId, flag)
    } catch (error) {
      container
        .resolve(ContainerRegistrationKeys.LOGGER)
        .error(
          `Mercado Pago: falha ao marcar o pedido ${orderId} com ${JSON.stringify(flag)}: ${reason(error)}`
        )
    }
  }
}

/** Resolve os "Pagamentos sem pedido" do carrinho; uma falha só vai ao log. */
async function settle(container: MedusaContainer, cartId: string): Promise<void> {
  try {
    await settleUnplacedPayments(container, cartId)
  } catch (error) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(
        `Mercado Pago: falha ao resolver os pagamentos sem pedido do carrinho ${cartId}: ${reason(error)}`
      )
  }
}

/**
 * Paga e valendo: aprovada, ou aprovada e depois reembolsada em parte. A
 * reembolsada em parte ainda vira pedido ("pagou pagou"), com a marca.
 */
const isPaid = (o: MpOrder) =>
  isApproved(o) || refundedState(o) === "partially_refunded"

function refundFlag(order: MpOrder, at: string): PaymentFlag | undefined {
  const refunded = refundedState(order)
  if (!refunded) {
    return undefined
  }
  return {
    type: refunded === "charged_back" ? "contestacao" : "reembolso_no_mp",
    mp_order_id: order.id,
    detail: { status: refunded, amount_cents: refundedCents(order) },
    at,
  }
}

const overStockFlag = (
  mpOrderId: string,
  items: OverStockItem[],
  at: string
): PaymentFlag => ({
  type: "acima_do_estoque",
  mp_order_id: mpOrderId,
  detail: { items },
  at,
})

function placementFlags(
  order: MpOrder,
  cart: ReconcileCart,
  overStock: OverStockItem[],
  at: string
): PaymentFlag[] {
  const flags: PaymentFlag[] = []
  if (overStock.length) {
    flags.push(overStockFlag(order.id, overStock, at))
  }
  // Valor-base pago: os juros do parcelamento não contam como diferença.
  const paidCents = paidBaseCents(order)
  const cartCents = toCents(Number(cart.total ?? 0))
  if (paidCents !== cartCents) {
    flags.push({
      type: "total_divergente",
      mp_order_id: order.id,
      detail: { paid_cents: paidCents, cart_cents: cartCents },
      at,
    })
  }
  const refund = refundFlag(order, at)
  if (refund) {
    flags.push(refund)
  }
  return flags
}

/**
 * Depois da conclusão: o pedido pode ter passado sem que esta reconciliação
 * ligasse a encomenda (outra janela aberta para a mesma variante). Saldo
 * negativo sem marca vira `acima_do_estoque`.
 */
async function negativeStockFlag(
  container: MedusaContainer,
  cartId: string,
  mpOrderId: string,
  at: string
): Promise<PaymentFlag[]> {
  try {
    const negative = await findNegativeStock(container, cartId)
    return negative.length ? [overStockFlag(mpOrderId, negative, at)] : []
  } catch (error) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(
        `Mercado Pago: falha ao conferir o estoque do carrinho ${cartId} depois do pedido: ${reason(error)}`
      )
    return []
  }
}

/**
 * Uma tentativa de criar o pedido: adota a Order numa sessão nova quando a do
 * carrinho não serve mais e conclui, mesmo sem estoque. Relê o carrinho, para
 * a segunda tentativa ver a sessão deixada pela primeira.
 */
async function placeOnce(
  container: MedusaContainer,
  cartId: string,
  mpOrderId: string,
  webhookSecret: string
): Promise<{ orderId: string; overStock: OverStockItem[] }> {
  const cart = await loadCart(container, cartId)
  if (!cart?.payment_collection?.id) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "carrinho sem coleção de pagamento"
    )
  }
  if (!usableSession(cart, mpOrderId)) {
    // Adota a Order numa sessão nova (a anterior, se houver, é apagada).
    // O total não é comparado: a Order divergente também vira pedido.
    await createPaymentSessionsWorkflow(container).run({
      input: {
        payment_collection_id: cart.payment_collection.id,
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
  const completed = await completeDespiteStock(container, cartId, () =>
    completeCartWorkflow(container).run({ input: { id: cartId } })
  )
  return { orderId: completed.result.result.id, overStock: completed.overStock }
}

async function reconcileLocked(
  container: MedusaContainer,
  client: MercadoPagoClient,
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

  // Reembolso ou contestação só viram marca no pedido; nada é devolvido aqui,
  // e nenhum refund é registrado no Medusa (ele chamaria o estorno no MP).
  // A Order reembolsada em parte sem pedido segue para virar pedido.
  const refund = refundFlag(order, at)
  if (refund && (orderId || !isPaid(order))) {
    if (orderId) {
      await notePaymentFlag(container, orderId, refund)
    }
    return { kind: "refund_noted", order_id: orderId }
  }

  if (!isPaid(order)) {
    return {
      kind: sessionStatusFor(order) === "pending" ? "waiting" : "ignored",
      order_id: orderId,
    }
  }

  if (orderId) {
    if (paidBy(cart, mpOrderId)) {
      await ensureCaptured(container, orderId, mpOrderId)
      await settle(container, cartId)
      return { kind: "already_placed", order_id: orderId }
    }
    // Outra Order já pagou este carrinho. O dono decide o que estornar.
    await notePaymentFlag(container, orderId, {
      type: "pagamento_em_dobro",
      mp_order_id: mpOrderId,
      detail: { paid_cents: paidBaseCents(order) },
      at,
    })
    return { kind: "double_payment", order_id: orderId }
  }

  let placed: { orderId: string; overStock: OverStockItem[] }
  try {
    placed = await placeOnce(container, cartId, mpOrderId, webhookSecret)
  } catch (error) {
    // Sem resposta do MP: a próxima tentativa decide, sem registrar incidente.
    if (isRetryableMercadoPagoError(error)) {
      throw error
    }
    // O core troca um erro passageiro do MP na autorização por
    // PAYMENT_AUTHORIZATION_ERROR. Consultar de novo separa os dois casos: sem
    // resposta, a função lança e nada é registrado. Outra recusa do MP não
    // apaga o rastro: vale a Order paga já consultada.
    let current = order
    try {
      current = await client.getOrder(mpOrderId)
    } catch (lookupError) {
      if (isRetryableMercadoPagoError(lookupError)) {
        throw lookupError
      }
      logger.warn(
        `Mercado Pago: a nova consulta da Order ${mpOrderId} falhou: ${reason(lookupError)}`
      )
    }
    if (!isPaid(current)) {
      logger.warn(
        `Mercado Pago: a Order ${mpOrderId} deixou de estar paga durante a conclusão do carrinho ${cartId}; nada registrado`
      )
      return { kind: "ignored" }
    }

    // Ainda paga: uma segunda tentativa, com o estoque conferido de novo,
    // antes de cair em "Pagamentos sem pedido".
    logger.warn(
      `Mercado Pago: a conclusão do carrinho ${cartId} falhou (${reason(error)}); tentando de novo`
    )
    try {
      placed = await placeOnce(container, cartId, mpOrderId, webhookSecret)
    } catch (retryError) {
      if (isRetryableMercadoPagoError(retryError)) {
        throw retryError
      }
      logger.error(
        `Mercado Pago: a Order ${mpOrderId} foi paga e o carrinho ${cartId} não virou pedido: ${reason(retryError)}`
      )
      await recordUnplaced(container, {
        mp_order_id: mpOrderId,
        cart_id: cartId,
        amount: paidBaseCents(current) / 100,
        reason: reason(retryError),
      })
      return { kind: "unplaced" }
    }
  }

  await ensureCaptured(container, placed.orderId, mpOrderId)
  const flags = placementFlags(order, cart, placed.overStock, at)
  if (!placed.overStock.length) {
    flags.push(...(await negativeStockFlag(container, cartId, mpOrderId, at)))
  }
  await flagPlacedOrder(container, placed.orderId, flags)
  await settle(container, cartId)
  return { kind: "placed", order_id: placed.orderId }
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
      reconcileLockKey(cartId),
      () => reconcileLocked(container, client, order, cartId, config.webhookSecret),
      { timeout: LOCK_TIMEOUT_SECONDS }
    )
}
