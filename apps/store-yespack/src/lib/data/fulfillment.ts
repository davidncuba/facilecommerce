"use server"

import { sdk } from "@lib/config"
import { HttpTypes } from "@medusajs/types"
import { getAuthHeaders, getCacheOptions } from "./cookies"

export const listCartShippingMethods = async (cartId: string) => {
  const headers = {
    ...(await getAuthHeaders()),
  }

  const next = {
    ...(await getCacheOptions("fulfillment")),
  }

  return sdk.client
    .fetch<HttpTypes.StoreShippingOptionListResponse>(
      `/store/shipping-options`,
      {
        method: "GET",
        query: {
          cart_id: cartId,
          // O prazo de entrega da opção fica em `metadata.delivery_days`, que
          // a Store API só devolve quando pedido.
          fields: "+metadata",
        },
        headers,
        next,
        cache: "force-cache",
      }
    )
    .then(({ shipping_options }) => shipping_options)
    .catch((error) => {
      // `null` é falha ao carregar; `[]`, nenhuma entrega para o endereço.
      console.error("[checkout] opções de frete indisponíveis:", error)
      return null
    })
}
