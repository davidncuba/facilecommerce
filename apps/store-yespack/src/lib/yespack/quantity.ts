import {
  normalizeQuantity,
  parseQuantity,
} from "@facilecommerce/ui/lib/wholesale"

/**
 * Maior quantidade vendável com o estoque disponível: o mínimo mais um número
 * inteiro de passos. `null` é sem limite (sem controle de estoque ou com
 * venda sob encomenda); `0` é esgotado.
 */
export function sellableMax(
  available: number | null,
  min: number,
  step: number
): number | null {
  if (available === null) {
    return null
  }

  if (available < min) {
    return 0
  }

  return min + Math.floor((available - min) / step) * step
}

export function isSoldOut(
  available: number | null,
  min: number,
  step: number
): boolean {
  return sellableMax(available, min, step) === 0
}

export type ClampedQuantity = {
  value: number
  adjusted: boolean
  reason: "min" | "step" | "max" | null
}

/**
 * Ajusta a quantidade ao mínimo, ao múltiplo e ao teto do estoque, dizendo o
 * motivo para a loja avisar o cliente. Entrada vazia ou inválida conta como
 * abaixo do mínimo.
 */
export function clampQuantity(
  raw: unknown,
  opts: { min: number; step: number; max: number | null }
): ClampedQuantity {
  const typed = parseQuantity(raw)
  const normalized = normalizeQuantity(raw, opts)

  if (opts.max !== null && normalized > opts.max) {
    return { value: opts.max, adjusted: true, reason: "max" }
  }

  if (normalized === typed) {
    return { value: normalized, adjusted: false, reason: null }
  }

  return {
    value: normalized,
    adjusted: true,
    reason: typed >= opts.min ? "step" : "min",
  }
}
