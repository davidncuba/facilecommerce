import type {
  MedusaContainer,
  RemoteQueryFunction,
} from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { validateEnv } from "../lib/config/env"
import { recordOrderRefs } from "../lib/mercadopago/order-refs"
import { releaseLeftoverBackorders } from "../lib/mercadopago/over-stock"
import { reconcileMercadoPagoOrder } from "../lib/mercadopago/reconcile"
import { MERCADOPAGO_PROVIDER_ID } from "../modules/mercadopago-payment"
import { PAYMENT_INCIDENTS_MODULE } from "../modules/payment-incidents"
import type PaymentIncidentsModuleService from "../modules/payment-incidents/service"
import { describeExternalError } from "../lib/log/safe-error"

const WINDOW_MS = 48 * 60 * 60 * 1000
const MAX_PER_RUN = 50
/** As autorizadas incluem as de pedidos já criados, descartadas depois. */
const SESSIONS_SCANNED = 500
/** "Pagamentos sem pedido" são tentados de novo devagar. */
const INCIDENT_RETRY_INTERVAL_MS = 30 * 60 * 1000
const INCIDENT_RETRY_WINDOW_MS = 48 * 60 * 60 * 1000
const INCIDENT_RETRIES_PER_RUN = 10
/** Orders guardadas lidas por rodada, e quantas são examinadas para escolhê-las. */
const ORDER_REFS_PER_RUN = 50
const ORDER_REFS_SCANNED = 200
/** Desfechos em que a Order já tem destino: pedido, marca ou incidente. */
const SETTLED_OUTCOMES = [
  "placed",
  "already_placed",
  "double_payment",
  "unplaced",
  "refund_noted",
]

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

const incidentsOf = (container: MedusaContainer) =>
  container.resolve<PaymentIncidentsModuleService>(PAYMENT_INCIDENTS_MODULE)
type Query = Omit<RemoteQueryFunction, symbol>

const since = () => new Date(Date.now() - WINDOW_MS)

/**
 * Sessões do MP recentes de carrinhos ainda não concluídos e fora de
 * "Pagamentos sem pedido". Além das pendentes, entram as autorizadas cujo
 * Payment o core cancelou numa conclusão que falhou: a Order continua paga e
 * o pedido ainda pode nascer.
 */
async function openCartWork(
  container: MedusaContainer,
  query: Query
): Promise<Work[]> {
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
  // Rede de segurança do registro feito na criação da sessão: a Order fica
  // guardada mesmo que a sessão suma depois.
  await recordOrderRefs(
    container,
    candidates.flatMap((session) => {
      const cartId = cartByCollection.get(session.payment_collection_id)
      return cartId
        ? [{ mp_order_id: session.data!.mp_order_id as string, cart_id: cartId }]
        : []
    })
  )
  const { data: openCarts } = await query.graph({
    entity: "cart",
    fields: ["id", "metadata"],
    filters: { id: [...new Set(cartByCollection.values())], completed_at: null },
  })
  // Um carrinho já em "Pagamentos sem pedido" não é tentado a cada rodada:
  // ele entra devagar, por `incidentWork`.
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
 * Carrinhos em "Pagamentos sem pedido" ainda abertos: no máximo uma tentativa
 * a cada 30 min por incidente, por 48 h desde o registro, e 10 carrinhos por
 * rodada. A tentativa é anotada antes de rodar. Um pedido criado resolve o
 * incidente e libera o carrinho.
 */
async function incidentWork(container: MedusaContainer): Promise<Work[]> {
  const incidents = incidentsOf(container)
  const due = await incidents.listRetryableUnplacedPayments({
    intervalMs: INCIDENT_RETRY_INTERVAL_MS,
    windowMs: INCIDENT_RETRY_WINDOW_MS,
    limit: INCIDENT_RETRIES_PER_RUN,
  })
  const carts = new Set<string>()
  const picked = due.filter(
    (row) =>
      !carts.has(row.cart_id) &&
      carts.size < INCIDENT_RETRIES_PER_RUN &&
      !!carts.add(row.cart_id)
  )
  await incidents.markUnplacedPaymentsAttempted(picked.map((row) => row.id))
  return picked.map((row) => ({ mpOrderId: row.mp_order_id, cartId: row.cart_id }))
}

/**
 * Orders guardadas na criação da sessão (`mercadopago_order_ref`) nas últimas
 * 48 h. O core apaga a sessão quando o total do carrinho muda; uma Order paga
 * nessa hora só aparece aqui. Ficam de fora as que já viraram pedido (um
 * Payment vivo dela num pedido) e as que já estão em "Pagamentos sem pedido":
 * essas saem da lista de vez. No máximo 50 por rodada, as nunca lidas antes e
 * depois as lidas há mais tempo.
 */
async function orderRefWork(
  container: MedusaContainer,
  query: Query,
  seen: Set<string>
): Promise<Work[]> {
  const incidents = incidentsOf(container)
  const refs = (
    await incidents.listScannableMercadoPagoOrderRefs({
      windowMs: WINDOW_MS,
      limit: ORDER_REFS_SCANNED,
    })
  ).filter((ref) => !seen.has(ref.mp_order_id))
  if (!refs.length) {
    return []
  }
  const ids = refs.map((ref) => ref.mp_order_id)

  const { data: payments } = await query.graph({
    entity: "payment",
    fields: ["data", "payment_collection_id"],
    filters: {
      provider_id: MERCADOPAGO_PROVIDER_ID,
      canceled_at: null,
      created_at: { $gte: since() },
    },
    pagination: { take: SESSIONS_SCANNED, order: { created_at: "DESC" } },
  })
  const paying = (payments as JobPayment[]).filter(
    (payment) =>
      typeof payment.data?.mp_order_id === "string" &&
      ids.includes(payment.data.mp_order_id)
  )
  const placedCollections = new Set<string>()
  if (paying.length) {
    const { data: links } = await query.graph({
      entity: "order_payment_collection",
      fields: ["payment_collection_id"],
      filters: {
        payment_collection_id: [...new Set(paying.map((p) => p.payment_collection_id))],
      },
    })
    for (const link of links as { payment_collection_id: string }[]) {
      placedCollections.add(link.payment_collection_id)
    }
  }
  const placed = new Set(
    paying
      .filter((payment) => placedCollections.has(payment.payment_collection_id))
      .map((payment) => payment.data!.mp_order_id as string)
  )
  const incident = new Set(
    (await incidents.listUnplacedPayments({ mp_order_id: ids }, { select: ["mp_order_id"] })).map(
      (row) => row.mp_order_id
    )
  )
  const done = ids.filter((id) => placed.has(id) || incident.has(id))
  await incidents.resolveMercadoPagoOrderRefs(done)

  const picked = refs
    .filter((ref) => !placed.has(ref.mp_order_id) && !incident.has(ref.mp_order_id))
    .slice(0, ORDER_REFS_PER_RUN)
  await incidents.markMercadoPagoOrderRefsChecked(picked.map((ref) => ref.id))
  return picked.map((ref) => ({ mpOrderId: ref.mp_order_id, cartId: ref.cart_id }))
}

/**
 * Rede de segurança para o webhook que não chegou, para a Order paga cuja
 * sessão o core apagou, para a captura que falhou, para os "Pagamentos sem
 * pedido" e para o `allow_backorder` que uma reconciliação interrompida
 * deixou ligado. Cada Order é reconciliada com a conferência do carrinho dono.
 */
export async function runReconcileMercadoPago(container: MedusaContainer) {
  if (!validateEnv(process.env).mercadopago) {
    return
  }
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)

  try {
    await releaseLeftoverBackorders(container)
  } catch (error) {
    const reason = describeExternalError(error)
    logger.error(`Mercado Pago: job não desligou o allow_backorder pendente: ${reason}`)
  }

  const seen = new Set<string>()
  const unique = (items: Work[]) =>
    items.filter(({ mpOrderId }) => !seen.has(mpOrderId) && !!seen.add(mpOrderId))
  const work = unique([
    ...(await openCartWork(container, query)).slice(0, MAX_PER_RUN),
    ...(await uncapturedWork(query)),
    ...(await incidentWork(container)),
  ])
  work.push(...unique(await orderRefWork(container, query, seen)))

  for (const { mpOrderId, cartId } of work) {
    try {
      const outcome = await reconcileMercadoPagoOrder(container, mpOrderId, cartId)
      if (outcome.kind !== "waiting") {
        logger.info(`Mercado Pago: job reconciliou a Order ${mpOrderId} (${outcome.kind})`)
      }
      if (SETTLED_OUTCOMES.includes(outcome.kind)) {
        await incidentsOf(container).resolveMercadoPagoOrderRefs([mpOrderId])
      }
    } catch (error) {
      const reason = describeExternalError(error)
      logger.warn(`Mercado Pago: job não reconciliou a Order ${mpOrderId}: ${reason}`)
    }
  }
}

/**
 * O agendador do Medusa. Com `MERCADOPAGO_RECONCILE_JOB=off` (os testes de
 * integração) não roda: os testes chamam `runReconcileMercadoPago` direto,
 * sem uma rodada agendada mexendo nos carrinhos deles ao mesmo tempo.
 */
export default async function reconcileMercadoPago(container: MedusaContainer) {
  if (process.env.MERCADOPAGO_RECONCILE_JOB?.trim() === "off") {
    return
  }
  await runReconcileMercadoPago(container)
}

export const config = {
  name: "reconcile-mercadopago",
  schedule: "*/2 * * * *",
}
