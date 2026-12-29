/** Quantos títulos o aviso mostra antes de resumir o resto em "+N". */
const MAX_TITLES = 3

/**
 * O aviso da troca de um valor de opção: o valor é compartilhado, e trocá-lo
 * muda também os outros produtos que o ligam. `null` quando não há outros.
 */
export function alsoChangesIn(products: { title: string }[]): string | null {
  if (!products.length) {
    return null
  }
  const titles = products
    .slice(0, MAX_TITLES)
    .map((product) => product.title)
    .join(", ")
  const rest = products.length - MAX_TITLES
  return `Também muda em: ${titles}${rest > 0 ? ` +${rest}` : ""}`
}
