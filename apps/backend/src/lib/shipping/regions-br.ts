/** UFs por região. Sem dependências: o admin também usa este arquivo. */
export const BR_REGIONS: Record<
  "Norte" | "Nordeste" | "Centro-Oeste" | "Sudeste" | "Sul",
  string[]
> = {
  Norte: ["AC", "AM", "AP", "PA", "RO", "RR", "TO"],
  Nordeste: ["AL", "BA", "CE", "MA", "PB", "PE", "PI", "RN", "SE"],
  "Centro-Oeste": ["DF", "GO", "MS", "MT"],
  Sudeste: ["SP", "RJ", "MG", "ES"],
  Sul: ["PR", "RS", "SC"],
}

export const BR_STATES: string[] = Object.values(BR_REGIONS).flat()
