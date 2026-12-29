export type SearchLanguage = "portuguese" | "english"

/**
 * Língua do índice de busca a partir do locale da loja. O provider postgres usa
 * a configuração de texto `medusa_search_<língua>`; a de português é criada pela
 * migração do módulo product-specs.
 */
export function searchLanguage(locale: string): SearchLanguage {
  return locale.toLowerCase().startsWith("pt") ? "portuguese" : "english"
}
