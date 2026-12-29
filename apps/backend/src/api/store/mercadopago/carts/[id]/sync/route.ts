import type { MedusaResponse, MedusaStoreRequest } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import {
  isRetryableMercadoPagoError,
  placedOrderId,
  reconcileMercadoPagoOrder,
} from "../../../../../../lib/mercadopago/reconcile"
import { MERCADOPAGO_PROVIDER_ID } from "../../../../../../modules/mercadopago-payment"

export type SyncState =
  | { state: "placed"; order_id: string }
  | { state: "waiting"; checkout_url?: string }
  | { state: "received" }
  | { state: "none" }

type SyncSession = {
  provider_id: string
  status: string
  created_at?: string | Date
  data?: Record<string, unknown> | null
}

const LIVE_STATUSES = ["pending", "requires_more", "authorized"]

const text = (value: unknown) =>
  typeof value === "string" && value ? value : undefined

/**
 * A página de retorno da loja pergunta se o carrinho já virou pedido. Quem
 * decide é a API do MP: a rota reconcilia a Order da sessão viva do carrinho.
 */
export async function POST(
  req: MedusaStoreRequest,
  res: MedusaResponse<SyncState>
) {
  const cartId = req.params.id
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const { data } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "cart",
    fields: [
      "id",
      "metadata",
      "payment_collection.payment_sessions.provider_id",
      "payment_collection.payment_sessions.status",
      "payment_collection.payment_sessions.created_at",
      "payment_collection.payment_sessions.data",
    ],
    filters: { id: cartId },
  })
  const cart = data[0] as
    | {
        metadata?: Record<string, unknown> | null
        payment_collection?: { payment_sessions?: SyncSession[] } | null
      }
    | undefined
  if (!cart) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Carrinho não encontrado")
  }

  const placed = await placedOrderId(req.scope, cartId)
  if (placed) {
    return res.json({ state: "placed", order_id: placed })
  }
  if (cart.metadata?.payment_received) {
    return res.json({ state: "received" })
  }

  const session = (cart.payment_collection?.payment_sessions ?? [])
    .filter(
      (s) =>
        s.provider_id === MERCADOPAGO_PROVIDER_ID &&
        LIVE_STATUSES.includes(s.status) &&
        text(s.data?.mp_order_id)
    )
    .sort((a, b) => +new Date(b.created_at ?? 0) - +new Date(a.created_at ?? 0))[0]
  if (!session) {
    return res.json({ state: "none" })
  }
  const mpOrderId = text(session.data?.mp_order_id)!
  const waiting: SyncState = {
    state: "waiting",
    checkout_url: text(session.data?.checkout_url),
  }

  let outcome
  try {
    outcome = await reconcileMercadoPagoOrder(req.scope, mpOrderId, cartId)
  } catch (error) {
    if (!isRetryableMercadoPagoError(error)) {
      throw error
    }
    // O MP não respondeu: a loja pergunta de novo daqui a pouco.
    logger.warn(`Mercado Pago: sync do carrinho ${cartId} sem resposta do MP`)
    return res.json(waiting)
  }

  if (outcome.order_id) {
    return res.json({ state: "placed", order_id: outcome.order_id })
  }
  switch (outcome.kind) {
    case "waiting":
      return res.json(waiting)
    case "unplaced":
      return res.json({ state: "received" })
    default:
      return res.json({ state: "none" })
  }
}
