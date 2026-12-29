import { sellableMax } from "@lib/yespack/quantity"

/**
 * Máximo vendável de uma linha do carrinho. A quantidade da própria linha
 * conta dentro do disponível (o Medusa confere a linha inteira ao mudar a
 * quantidade); só as outras linhas da mesma variante saem dele. `null` é sem
 * limite.
 */
export function lineMax({
  available,
  otherLines,
  min,
  step,
}: {
  /** Disponível da variante; `null` sem controle de estoque. */
  available: number | null
  /** Caixas da mesma variante nas outras linhas do carrinho. */
  otherLines: number
  min: number
  step: number
}): number | null {
  if (available === null) {
    return null
  }

  return sellableMax(Math.max(0, available - otherLines), min, step)
}
