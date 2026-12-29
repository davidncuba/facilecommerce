import { cartErrorMessage } from "./cart-messages"

export type CartFailure = { ok: false; message: string }

/** Recusas esperadas do negócio (mínimo, múltiplo e estoque). */
const EXPECTED_REFUSAL =
  /^(A quantidade mínima|Este produto é vendido em múltiplos|Não há caixas suficientes)/

/**
 * Resultado de uma server action do carrinho que falhou, com a mensagem já em
 * pt-BR: em produção o Next esconde a mensagem de um erro lançado numa server
 * action. Recusa esperada vai para o `warn`; o resto, para o `error`.
 */
export function cartFailure(scope: string, error: unknown): CartFailure {
  const message = cartErrorMessage(error)

  if (EXPECTED_REFUSAL.test(message)) {
    console.warn(`[${scope}] carrinho recusou:`, message, error)
  } else {
    console.error(`[${scope}] erro no carrinho:`, error)
  }

  return { ok: false, message }
}
