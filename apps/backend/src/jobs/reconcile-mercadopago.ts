import type { MedusaContainer } from "@medusajs/framework/types"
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

/**
 * Rede de segurança para o webhook que não chegou: reconcilia as Orders das
 * sessões do MP recentes de carrinhos ainda não concluídos. Além das
 * pendentes, entram as autorizadas cujo Payment o core cancelou numa
 * conclusão que falhou: a Order continua paga e o pedido ainda pode nascer.
 */
export default async function reconcileMercadoPago(container: MedusaContainer) {
  if (!validateEnv(process.env).mercadopago) {
    return
  }
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)

  const { data: sessions } = await query.graph({
    entity: "payment_session",
    fields: ["status", "payment_collection_id", "data", "payment.canceled_at"],
    filters: {
      provider_id: MERCADOPAGO_PROVIDER_ID,
      status: ["pending", "authorized"],
      created_at: { $gte: new Date(Date.now() - WINDOW_MS) },
    },
    pagination: { take: SESSIONS_SCANNED, order: { created_at: "DESC" } },
  })
  const candidates = (sessions as JobSession[]).filter(
    (session) =>
      typeof session.data?.mp_order_id === "string" &&
      (session.status === "pending" || !!session.payment?.canceled_at)
  )
  if (!candidates.length) {
    return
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
    fields: ["id"],
    filters: { id: [...new Set(cartByCollection.values())], completed_at: null },
  })
  const open = new Set((openCarts as { id: string }[]).map((cart) => cart.id))

  const seen = new Set<string>()
  const work: { mpOrderId: string; cartId: string }[] = []
  for (const session of candidates) {
    const mpOrderId = session.data!.mp_order_id as string
    const cartId = cartByCollection.get(session.payment_collection_id)
    if (cartId && open.has(cartId) && !seen.has(mpOrderId)) {
      seen.add(mpOrderId)
      work.push({ mpOrderId, cartId })
    }
  }

  for (const { mpOrderId, cartId } of work.slice(0, MAX_PER_RUN)) {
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
