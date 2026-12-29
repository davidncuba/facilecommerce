"use server"

import { addToCart } from "@lib/data/cart"
import { cartErrorMessage } from "@lib/yespack/cart-messages"
import { STORE_COUNTRY } from "@lib/yespack/region-constants"

export type AddToCartResult = { ok: true } | { ok: false; message: string }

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
    return { ok: true }
  } catch (error) {
    console.error("[produto] carrinho recusou:", error)
    return { ok: false, message: cartErrorMessage(error) }
  }
}
