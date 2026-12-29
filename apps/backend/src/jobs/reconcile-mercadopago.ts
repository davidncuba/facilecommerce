import type {
  MedusaContainer,
  RemoteQueryFunction,
} from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { validateEnv } from "../lib/config/env"
import { reconcileMercadoPagoOrder } from "../lib/mercadopago/reconcile"
import { MERCADOPAGO_PROVIDER_ID } from "../modules/mercadopago-payment"

const WINDOW_MS = 48 * 60 * 60 * 1000
const MAX_PER_RUN = 50
/** As autorizadas incluem as de pedidos já criados, descartadas depois. */
const SESSIONS_SCANNED = 500

type JobSession = {
  status: string
  payment_collection_id: string
  data?: Record<string, unknown> | null
  payment?: { canceled_at?: unknown } | null
}

type JobPayment = {
  payment_collection_id: string
  data?: Record<string, unknown> | null
}

type Work = { mpOrderId: string; cartId: string }
type Query = Omit<RemoteQueryFunction, symbol>

const since = () => new Date(Date.now() - WINDOW_MS)

/**
 * Sessões do MP recentes de carrinhos ainda não concluídos e fora de
 * "Pagamentos sem pedido". Além das pendentes, entram as autorizadas cujo
 * Payment o core cancelou numa conclusão que falhou: a Order continua paga e
 * o pedido ainda pode nascer.
 */
async function openCartWork(query: Query): Promise<Work[]> {
  const { data: sessions } = await query.graph({
    entity: "payment_session",
    fields: ["status", "payment_collection_id", "data", "payment.canceled_at"],
    filters: {
      provider_id: MERCADOPAGO_PROVIDER_ID,
      status: ["pending", "authorized"],
      created_at: { $gte: since() },
    },
    pagination: { take: SESSIONS_SCANNED, order: { created_at: "DESC" } },
  })
  const candidates = (sessions as JobSession[]).filter(
    (session) =>
      typeof session.data?.mp_order_id === "string" &&
      (session.status === "pending" || !!session.payment?.canceled_at)
  )
  if (!candidates.length) {
    return []
  }

  const { data: links } = await query.graph({
    entity: "cart_payment_collection",
    fields: ["cart_id", "payment_collection_id"],
    filters: {
      payment_collection_id: [...new Set(candidates.map((s) => s.payment_collection_id))],
    },
  })
  const cartByCollection = new Map<string, string>(
    (links as { cart_id: string; payment_collection_id: string }[]).map((link) => [
      link.payment_collection_id,
      link.cart_id,
    ])
  )
  const { data: openCarts } = await query.graph({
    entity: "cart",
    fields: ["id", "metadata"],
    filters: { id: [...new Set(cartByCollection.values())], completed_at: null },
  })
  // Um carrinho já em "Pagamentos sem pedido" não é tentado de novo a cada
  // rodada: a nova tentativa vem do webhook repetido ou do dono.
  const open = new Set(
    (openCarts as { id: string; metadata?: Record<string, unknown> | null }[])
      .filter((cart) => !cart.metadata?.payment_received)
      .map((cart) => cart.id)
  )

  return candidates.flatMap((session) => {
    const cartId = cartByCollection.get(session.payment_collection_id)
    return cartId && open.has(cartId)
      ? [{ mpOrderId: session.data!.mp_order_id as string, cartId }]
      : []
  })
}

/**
 * Pedidos já criados cujo Payment do MP ficou sem captura (a captura falhou
 * depois da conclusão). A reconciliação cai em `already_placed` e registra a
 * captura, que não chama o MP; uma Order já estornada no painel não é
 * capturada.
 */
async function uncapturedWork(query: Query): Promise<Work[]> {
  const { data: payments } = await query.graph({
    entity: "payment",
    fields: ["data", "payment_collection_id"],
    filters: {
      provider_id: MERCADOPAGO_PROVIDER_ID,
      captured_at: null,
      canceled_at: null,
      created_at: { $gte: since() },
    },
    pagination: { take: MAX_PER_RUN, order: { created_at: "DESC" } },
  })
  const candidates = (payments as JobPayment[]).filter(
    (payment) =>
      typeof payment.data?.mp_order_id === "string" &&
      typeof payment.data?.cart_id === "string"
  )
  if (!candidates.length) {
    return []
  }
  const { data: links } = await query.graph({
    entity: "order_payment_collection",
    fields: ["payment_collection_id"],
    filters: {
      payment_collection_id: [...new Set(candidates.map((p) => p.payment_collection_id))],
    },
  })
  const placed = new Set(
    (links as { payment_collection_id: string }[]).map((l) => l.payment_collection_id)
  )
  return candidates
    .filter((payment) => placed.has(payment.payment_collection_id))
    .map((payment) => ({
      mpOrderId: payment.data!.mp_order_id as string,
      cartId: payment.data!.cart_id as string,
    }))
}

/**
 * Rede de segurança para o webhook que não chegou e para a captura que
 * falhou. Cada Order é reconciliada com a conferência do carrinho dono.
 */
export default async function reconcileMercadoPago(container: MedusaContainer) {
  if (!validateEnv(process.env).mercadopago) {
    return
  }
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)

  const seen = new Set<string>()
  const work = [
    ...(await openCartWork(query)).slice(0, MAX_PER_RUN),
    ...(await uncapturedWork(query)),
  ].filter(({ mpOrderId }) => !seen.has(mpOrderId) && !!seen.add(mpOrderId))

  for (const { mpOrderId, cartId } of work) {
    try {
      const outcome = await reconcileMercadoPagoOrder(container, mpOrderId, cartId)
      if (outcome.kind !== "waiting") {
        logger.info(`Mercado Pago: job reconciliou a Order ${mpOrderId} (${outcome.kind})`)
      }
    } catch (error) {
      const reason = (error as { message?: string })?.message ?? String(error)
      logger.warn(`Mercado Pago: job não reconciliou a Order ${mpOrderId}: ${reason}`)
    }
  }
}

export const config = {
  name: "reconcile-mercadopago",
  schedule: "*/2 * * * *",
}
