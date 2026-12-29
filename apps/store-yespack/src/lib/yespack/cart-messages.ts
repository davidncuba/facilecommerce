/** As duas recusas de quantidade do servidor, com o texto exato. */
const QUANTITY_MESSAGES = [
  /A quantidade mínima deste produto é \d+ caixas\./,
  /Este produto é vendido em múltiplos de \d+ caixas\./,
]

const STOCK = /inventory|stock|estoque/i
const AVAILABLE = /(?:available|dispon[ií]vel)\D{0,3}(\d+)/i

// O backend não marca o idioma da mensagem: vale como pt-BR a que tem acento
// ou palavra comum em português e nenhuma palavra típica das do Medusa.
const PORTUGUESE =
  /[áàâãéêíóôõúç]|\b(não|carrinho|produto|caixas|cupom|informe|comprador)\b/i
const ENGLISH = /\b(the|not|does|is|are|with|for|cannot|invalid|required)\b/i

const GENERIC = "Não foi possível atualizar o carrinho. Tente de novo."

/** Códigos enviados que o Medusa não aplicou ao carrinho. */
export function droppedCoupons(
  sent: string[],
  cart: { promotions?: { code?: string | null }[] }
): string[] {
  const applied = new Set(
    (cart.promotions ?? []).map(({ code }) => code?.toUpperCase())
  )

  return sent.filter((code) => !applied.has(code.toUpperCase()))
}

// O `medusaError` do starter põe este prefixo na recusa do servidor (o
// `FetchError` do js-sdk não tem `response`).
const STARTER_PREFIX = /^Error setting up the request: /

const messageOf = (error: unknown): string => {
  if (typeof error === "string") {
    return error
  }

  const message = (error as { message?: unknown } | null | undefined)?.message

  return typeof message === "string" ? message.replace(STARTER_PREFIX, "") : ""
}

/**
 * Mensagem em pt-BR para mostrar ao cliente quando o carrinho recusa. Sem
 * texto aproveitável do servidor, devolve `fallback`.
 */
export function cartErrorMessage(error: unknown, fallback = GENERIC): string {
  const message = messageOf(error)

  for (const pattern of QUANTITY_MESSAGES) {
    const found = message.match(pattern)

    if (found) {
      return found[0]
    }
  }

  if (STOCK.test(message)) {
    const available = message.match(AVAILABLE)?.[1]
    const text = "Não há caixas suficientes em estoque."

    return available ? `${text} Disponível: ${available}.` : text
  }

  if (PORTUGUESE.test(message) && !ENGLISH.test(message)) {
    // O `medusaError` do starter acrescenta um ponto ao que já tem um.
    return message.replace(/\.{2,}$/, ".")
  }

  return fallback
}

/** Mínimo da faixa de atacado aplicada à linha, ou `null` sem atacado. */
export function hasWholesale(line: {
  metadata?: Record<string, unknown> | null
}): number | null {
  const min = Number(line.metadata?.wholesale_tier_min_quantity)

  return min > 0 ? min : null
}
