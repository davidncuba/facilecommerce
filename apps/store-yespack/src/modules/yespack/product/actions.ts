"use server"

import { addToCart, retrieveCart } from "@lib/data/cart"
import { cartFailure, type CartFailure } from "@lib/yespack/cart-failure"
import { STORE_COUNTRY } from "@lib/yespack/region-constants"
import { quantityInCart } from "@lib/yespack/stock"

export type AddToCartResult =
  /**
   * `inCart`: caixas da variante no carrinho depois; `null` se o carrinho não
   * foi lido (falha ou nenhum carrinho devolvido).
   */
  { ok: true; inCart: number | null } | CartFailure

const cartQuantity = (variantId: string): Promise<number | null> =>
  retrieveCart(undefined, "id,*items")
    .then((cart) => (cart ? quantityInCart(cart, variantId) : null))
    .catch((error: unknown) => {
      console.error("[produto] carrinho não lido depois de adicionar:", error)
      return null
    })

/** Adiciona ao carrinho e devolve a recusa já em pt-BR. */
export async function addToCartAction(input: {
  variantId: string
  quantity: number
}): Promise<AddToCartResult> {
  try {
    await addToCart({ ...input, countryCode: STORE_COUNTRY })
  } catch (error) {
    return cartFailure("produto", error)
  }

  return { ok: true, inCart: await cartQuantity(input.variantId) }
}
