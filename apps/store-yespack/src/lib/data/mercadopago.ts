// Sem "use server": quem chama é a action do checkout, com o carrinho do cookie.
import "server-only"

import { sdk } from "@lib/config"
import { backendHeaders } from "@lib/yespack/backend-headers"
import { clientIp } from "@lib/yespack/client-ip"

/** Repetido do backend (`modules/mercadopago-payment`). */
export const MERCADOPAGO_PROVIDER_ID = "pp_mercadopago_mercadopago"

export type SyncState =
  | { state: "placed"; order_id: string }
  | { state: "waiting"; checkout_url?: string }
  | { state: "received" }
  | { state: "none" }

/**
 * Pergunta ao backend se o carrinho já virou pedido. Repassa o IP do cliente,
 * porque a rota limita as consultas por IP.
 */
export async function syncMercadoPagoCart(cartId: string): Promise<SyncState> {
  return sdk.client.fetch<SyncState>(
    `/store/mercadopago/carts/${encodeURIComponent(cartId)}/sync`,
    {
      method: "POST",
      headers: backendHeaders(await clientIp()),
      cache: "no-store",
    }
  )
}
