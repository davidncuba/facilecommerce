export type DocumentType = "pf" | "pj"

/** Tamanho sem pontuação e onde entra a pontuação de cada documento. */
const FORMAT: Record<
  DocumentType,
  { length: number; punctuation: Record<number, string> }
> = {
  pf: { length: 11, punctuation: { 3: ".", 6: ".", 9: "-" } }, // 000.000.000-00
  pj: { length: 14, punctuation: { 2: ".", 5: ".", 8: "/", 12: "-" } }, // 00.000.000/0000-00
}

const VISIBLE = 3

const characters = (value: string) => [
  ...value.replace(/[^0-9a-z]/gi, "").toUpperCase(),
]

/**
 * Os 3 últimos caracteres do documento completo (com ou sem pontuação), em
 * maiúsculas. `""` quando o tamanho não é o do tipo.
 */
export function documentEnd(type: DocumentType, document: string): string {
  const all = characters(document)

  return all.length === FORMAT[type].length ? all.slice(-VISIBLE).join("") : ""
}

/**
 * CPF ou CNPJ (inclusive o alfanumérico) com a pontuação do tipo e só os 3
 * últimos caracteres (`end`) à mostra. `""` se `end` não tem 3 caracteres.
 */
export function maskDocument(type: DocumentType, end: string): string {
  const visible = characters(end)
  const { length, punctuation } = FORMAT[type]

  if (visible.length !== VISIBLE) {
    return ""
  }

  return Array.from({ length }, (_, index) => {
    const position = index - (length - VISIBLE)

    return (
      (punctuation[index] ?? "") + (position >= 0 ? visible[position] : "•")
    )
  }).join("")
}
