// Sem "use server": o documento completo do comprador é lido aqui e só sai
// mascarado, sem virar uma action que o navegador possa chamar.
import "server-only"

import { sdk } from "@lib/config"
import {
  documentEnd,
  maskDocument,
  type DocumentType,
} from "@modules/yespack/order/mask-document"
import type { HttpTypes } from "@medusajs/types"

import { getAuthHeaders } from "./cookies"

export type BuyerDocument = { type: DocumentType; masked: string }

export type ConfirmedOrder = {
  order: HttpTypes.StoreOrder
  document: BuyerDocument | null
}

// Só o formato de id: nada de `..` ou `/` no caminho da API.
const ORDER_ID = /^order_[0-9a-z_]+$/i

const statusOf = (error: unknown) => (error as { status?: number })?.status

/**
 * A rota de pedido da loja não devolve `order.metadata`: o comprador é lido do
 * carrinho que virou o pedido, onde o checkout o gravou (depois da conclusão,
 * só o tipo e o fim do documento). Se a leitura falhar, o pedido aparece sem
 * o documento.
 */
async function loadDocument(
  cartId: string | undefined,
  headers: Record<string, string>
): Promise<BuyerDocument | null> {
  if (!cartId) {
    return null
  }

  try {
    const { cart } = await sdk.client.fetch<HttpTypes.StoreCartResponse>(
      `/store/carts/${cartId}`,
      {
        method: "GET",
        query: { fields: "id,metadata" },
        headers,
        cache: "no-store",
      }
    )
    const buyer = cart.metadata?.buyer as
      | { type?: unknown; document?: unknown; document_end?: unknown }
      | undefined
    const type: DocumentType = buyer?.type === "pj" ? "pj" : "pf"
    // Concluído o pedido, o backend deixa no carrinho só o fim do documento;
    // até lá, o comprador inteiro.
    const end =
      typeof buyer?.document_end === "string"
        ? buyer.document_end
        : typeof buyer?.document === "string"
        ? documentEnd(type, buyer.document)
        : ""
    const masked = maskDocument(type, end)

    return masked ? { type, masked } : null
  } catch (error) {
    console.error("[pedido] documento do comprador indisponível:", error)
    return null
  }
}

/**
 * Pedido para a página de confirmação, aberto pelo id (que não se adivinha).
 * `null` quando ele não existe; outras falhas são lançadas.
 */
export async function retrieveConfirmedOrder(
  id: string
): Promise<ConfirmedOrder | null> {
  if (!ORDER_ID.test(id)) {
    return null
  }

  const headers = { ...(await getAuthHeaders()) }

  try {
    const { order } = await sdk.client.fetch<{
      order: HttpTypes.StoreOrder & { cart?: { id: string } | null }
    }>(`/store/orders/${id}`, {
      method: "GET",
      query: { fields: "+cart.id" },
      headers,
      cache: "no-store",
    })

    return { order, document: await loadDocument(order.cart?.id, headers) }
  } catch (error) {
    if (statusOf(error) === 404) {
      console.warn("[pedido] pedido não encontrado:", error)
      return null
    }

    console.error("[pedido] pedido indisponível:", error)
    throw error
  }
}
