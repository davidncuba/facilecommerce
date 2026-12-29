"use server"

import {
  applyPromotions,
  deleteLineItem,
  removeDiscount,
  updateLineItem,
} from "@lib/data/cart"
import { cartFailure, type CartFailure } from "@lib/yespack/cart-failure"
import { droppedCoupons } from "@lib/yespack/cart-messages"

export type CartActionResult = { ok: true } | CartFailure

export type ApplyCouponResult =
  /** `applied: false`: o Medusa aceitou o pedido, mas deixou o código de fora. */
  { ok: true; applied: boolean } | CartFailure

export async function updateLineAction(input: {
  lineId: string
  quantity: number
}): Promise<CartActionResult> {
  try {
    await updateLineItem(input)
    return { ok: true }
  } catch (error) {
    return cartFailure("carrinho", error)
  }
}

export async function removeLineAction(
  lineId: string
): Promise<CartActionResult> {
  try {
    await deleteLineItem(lineId)
    return { ok: true }
  } catch (error) {
    return cartFailure("carrinho", error)
  }
}

/** Aplica o código junto com os que o carrinho já tem. */
export async function applyCouponAction(input: {
  code: string
  current: string[]
}): Promise<ApplyCouponResult> {
  try {
    const cart = await applyPromotions([...input.current, input.code])

    return {
      ok: true,
      applied: droppedCoupons([input.code], cart).length === 0,
    }
  } catch (error) {
    return cartFailure("cupom", error)
  }
}

export async function removeCouponAction(
  code: string
): Promise<CartActionResult> {
  try {
    await removeDiscount(code)
    return { ok: true }
  } catch (error) {
    return cartFailure("cupom", error)
  }
}
