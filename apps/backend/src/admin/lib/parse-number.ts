/** Ponto de milhar sem vírgula: grupos de três, como em "1.000". */
const GROUPED = /^\d{1,3}(\.\d{3})+$/

/**
 * Número digitado em pt-BR. Com vírgula, ela é o decimal e os pontos são de
 * milhar; sem vírgula, o ponto só é de milhar em grupos de três. Vazio é null;
 * texto inválido é NaN.
 */
export function parseNumber(value: string): number | null {
  const text = value.trim()
  if (!text) {
    return null
  }
  if (text.includes(",")) {
    return Number(text.replace(/\./g, "").replace(",", "."))
  }
  return Number(GROUPED.test(text) ? text.replace(/\./g, "") : text)
}
