"use server"

import { addToCart, retrieveCart } from "@lib/data/cart"
import { cartErrorMessage } from "@lib/yespack/cart-messages"
import { STORE_COUNTRY } from "@lib/yespack/region-constants"
import { quantityInCart } from "@lib/yespack/stock"

export type AddToCartResult =
  /** `inCart`: caixas da variante no carrinho depois; `null` se não deu para ler. */
  { ok: true; inCart: number | null } | { ok: false; message: string }

/** Recusas esperadas do negócio (mínimo, múltiplo e estoque). */
const EXPECTED_REFUSAL =
  /^(A quantidade mínima|Este produto é vendido em múltiplos|Não há caixas suficientes)/

const cartQuantity = (variantId: string): Promise<number | null> =>
  retrieveCart(undefined, "id,*items")
    .then((cart) => quantityInCart(cart, variantId))
    .catch((error: unknown) => {
      console.error("[produto] carrinho não lido depois de adicionar:", error)
      return null
    })

/**
 * Adiciona ao carrinho e devolve a recusa já em pt-BR: em produção o Next
 * esconde a mensagem de um erro lançado numa server action.
 */
export async function addToCartAction(input: {
  variantId: string
  quantity: number
}): Promise<AddToCartResult> {
  try {
    await addToCart({ ...input, countryCode: STORE_COUNTRY })
  } catch (error) {
    const message = cartErrorMessage(error)

    if (EXPECTED_REFUSAL.test(message)) {
      console.warn("[produto] carrinho recusou:", message)
    } else {
      console.error("[produto] erro ao adicionar ao carrinho:", error)
    }

    return { ok: false, message }
  }

  return { ok: true, inCart: await cartQuantity(input.variantId) }
}
