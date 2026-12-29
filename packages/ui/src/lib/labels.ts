/*
 * Textos fixos dos componentes. São escolhidos pelo `locale`, e não passados
 * por prop, porque funções não atravessam do servidor para o cliente no Next.
 */
export type UiLabels = {
  previousPrice: string
  wholesale: string
  wholesaleFrom: (quantity: number) => string
  soldOut: string
  quantity: string
  decreaseQuantity: string
  increaseQuantity: string
  unit: string
  unitSingular: string
  /** Texto antes e depois do preço da próxima faixa. */
  missing: (count: number, unit: string) => [before: string, after: string]
  bestPrice: string
  tiersCaption: string
  unitPrice: string
  orMore: (min: number) => string
  range: (min: number, max: number) => string
}

const ptBR: UiLabels = {
  previousPrice: "Preço anterior: ",
  wholesale: "Atacado: ",
  wholesaleFrom: (quantity) =>
    `Atacado a partir de ${quantity} ${quantity === 1 ? "caixa" : "caixas"}: `,
  soldOut: "Esgotado",
  quantity: "Quantidade",
  decreaseQuantity: "Diminuir quantidade",
  increaseQuantity: "Aumentar quantidade",
  unit: "caixas",
  unitSingular: "caixa",
  missing: (count, unit) => [
    `${count === 1 ? "Falta" : "Faltam"} ${count} ${unit} para o preço de atacado (`,
    " cada)",
  ],
  bestPrice: "Você já está no melhor preço de atacado",
  tiersCaption: "Preços de atacado por quantidade",
  unitPrice: "Preço por caixa",
  orMore: (min) => `${min} ou mais`,
  range: (min, max) => `${min} a ${max}`,
}

const enGB: UiLabels = {
  previousPrice: "Previous price: ",
  wholesale: "Bulk price: ",
  wholesaleFrom: (quantity) =>
    `Bulk price from ${quantity} ${quantity === 1 ? "item" : "items"}: `,
  soldOut: "Sold out",
  quantity: "Quantity",
  decreaseQuantity: "Decrease quantity",
  increaseQuantity: "Increase quantity",
  unit: "items",
  unitSingular: "item",
  missing: (count, unit) => [
    `Add ${count} more ${unit} for the bulk price (`,
    " each)",
  ],
  bestPrice: "You already have the best bulk price",
  tiersCaption: "Bulk prices by quantity",
  unitPrice: "Price each",
  orMore: (min) => `${min} or more`,
  range: (min, max) => `${min} to ${max}`,
}

export const isEnglish = (locale: string) => /^en\b/i.test(locale)

export const labelsFor = (locale: string): UiLabels =>
  isEnglish(locale) ? enGB : ptBR
