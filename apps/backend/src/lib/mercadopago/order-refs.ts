import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { MERCADOPAGO_PROVIDER_ID } from "../../modules/mercadopago-payment"
import { PAYMENT_INCIDENTS_MODULE } from "../../modules/payment-incidents"
import type PaymentIncidentsModuleService from "../../modules/payment-incidents/service"
import type { OrderRefInput } from "../../modules/payment-incidents/service"
import { describeExternalError } from "../log/safe-error"

// A mensagem de um erro do MP (ou de um workflow) pode repetir dados do comprador.
const reason = describeExternalError

/**
 * Guarda as Orders do MP com o carrinho delas, para o job achar uma Order paga
 * mesmo depois de o core apagar a sessão. Uma falha aqui não impede o
 * pagamento: vai ao log, e o job grava de novo as sessões que encontrar.
 */
export async function recordOrderRefs(
  container: MedusaContainer,
  rows: OrderRefInput[]
): Promise<void> {
  if (!rows.length) {
    return
  }
  try {
    await container
      .resolve<PaymentIncidentsModuleService>(PAYMENT_INCIDENTS_MODULE)
      .recordMercadoPagoOrderRefs(rows)
  } catch (error) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(
        `Mercado Pago: falha ao guardar as Orders ${rows.map((row) => row.mp_order_id).join(", ")}: ${reason(error)}`
      )
  }
}

type CollectionSession = {
  provider_id: string
  data?: Record<string, unknown> | null
}

/** Guarda as Orders das sessões do MP de uma coleção de pagamento de carrinho. */
export async function recordCollectionOrderRefs(
  container: MedusaContainer,
  collectionId: string
): Promise<void> {
  try {
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const { data: links } = await query.graph({
      entity: "cart_payment_collection",
      fields: ["cart_id"],
      filters: { payment_collection_id: collectionId },
    })
    const cartId = (links[0] as { cart_id?: string } | undefined)?.cart_id
    if (!cartId) {
      return
    }
    const { data: sessions } = await query.graph({
      entity: "payment_session",
      fields: ["provider_id", "data"],
      filters: { payment_collection_id: collectionId },
    })
    const rows = (sessions as CollectionSession[]).flatMap((session) => {
      const mpOrderId = session.data?.mp_order_id
      return session.provider_id === MERCADOPAGO_PROVIDER_ID &&
        typeof mpOrderId === "string" &&
        mpOrderId
        ? [{ mp_order_id: mpOrderId, cart_id: cartId }]
        : []
    })
    await recordOrderRefs(container, rows)
  } catch (error) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(
        `Mercado Pago: falha ao ler as sessões da coleção ${collectionId}: ${reason(error)}`
      )
  }
}
