/** Regra de frete grátis da loja. Datas "AAAA-MM-DD"; `states` vazio é o Brasil todo. */
export type FreeShippingRule = {
  enabled: boolean
  min_subtotal: number | null
  starts_on: string | null
  ends_on: string | null
  states: string[]
}

/** O dia de `date` em São Paulo, como "AAAA-MM-DD". */
const saoPauloDay = (date: Date) =>
  // O locale en-CA escreve a data nesse formato.
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date)

const cents = (value: number) => Math.round(value * 100)

/**
 * `subtotal`: itens com desconto e sem frete, em reais. `state`: UF do CEP de
 * entrega. O período é inclusivo nas duas pontas.
 */
export function isFreeShippingActive(
  rule: FreeShippingRule | null,
  input: { subtotal: number; state: string | null; now: Date }
): boolean {
  if (!rule?.enabled) {
    return false
  }
  const { min_subtotal, starts_on, ends_on, states } = rule
  if (min_subtotal !== null && cents(input.subtotal) < cents(min_subtotal)) {
    return false
  }
  const today = saoPauloDay(input.now)
  if ((starts_on && today < starts_on) || (ends_on && today > ends_on)) {
    return false
  }
  return !states.length || (!!input.state && states.includes(input.state))
}
