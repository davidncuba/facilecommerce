/** Onde entra a pontuação de cada documento, pelo tamanho sem pontuação. */
const PUNCTUATION: Record<number, Record<number, string>> = {
  11: { 3: ".", 6: ".", 9: "-" }, // CPF: 000.000.000-00
  14: { 2: ".", 5: ".", 8: "/", 12: "-" }, // CNPJ: 00.000.000/0000-00
}

const VISIBLE = 3

/**
 * CPF ou CNPJ (inclusive o alfanumérico) com a pontuação do tipo e só os 3
 * últimos caracteres à mostra. `""` para o que não é nem um nem outro.
 */
export function maskDocument(document: string): string {
  const characters = [...document.replace(/[^0-9a-z]/gi, "").toUpperCase()]
  const punctuation = PUNCTUATION[characters.length]

  if (!punctuation) {
    return ""
  }

  return characters
    .map((character, index) => {
      const visible = index >= characters.length - VISIBLE

      return (punctuation[index] ?? "") + (visible ? character : "•")
    })
    .join("")
}
