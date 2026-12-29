export const PAGE_SIZE = 24

/** `?page=` válido (inteiro >= 1); qualquer outra coisa é a página 1. */
export function parsePage(raw: string | string[] | undefined): number {
  const value = Number(Array.isArray(raw) ? raw[0] : raw)

  return Number.isSafeInteger(value) && value >= 1 ? value : 1
}
