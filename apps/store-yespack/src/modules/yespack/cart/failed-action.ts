import type { CartFailure } from "@lib/yespack/cart-failure"
import { cartErrorMessage } from "@lib/yespack/cart-messages"

/** Server action rejeitada no cliente (rede, por exemplo): texto em pt-BR. */
export const failedAction = (error: unknown): CartFailure => ({
  ok: false,
  message: cartErrorMessage(error),
})
