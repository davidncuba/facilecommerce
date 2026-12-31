const BRL = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
})

const DATE = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
})

export const formatBRL = (value: number) => BRL.format(value)

export const formatDate = (iso: string) => DATE.format(new Date(iso))
