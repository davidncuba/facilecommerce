/** Formato de `order.metadata.payment_flags` (ver `lib/mercadopago/flags`). */
export type PaymentFlag = {
  type:
    | "acima_do_estoque"
    | "total_divergente"
    | "pagamento_em_dobro"
    | "reembolso_no_mp"
    | "contestacao"
  mp_order_id: string
  detail: Record<string, unknown>
  at: string
}

/** Rótulos exatos; o teste confere que são os mesmos do backend. */
export const PAYMENT_FLAG_LABELS: Record<PaymentFlag["type"], string> = {
  acima_do_estoque: "Acima do estoque — produzir",
  total_divergente: "Total divergente",
  pagamento_em_dobro: "Pagamento em dobro",
  reembolso_no_mp: "Reembolso feito no Mercado Pago",
  contestacao: "Contestação no cartão",
}

const REFUND_LABELS: Record<string, string> = {
  refunded: "Reembolso total",
  partially_refunded: "Reembolso parcial",
  charged_back: "Pagamento contestado",
}

type Metadata = Record<string, unknown>

const isRecord = (value: unknown): value is Metadata =>
  !!value && typeof value === "object" && !Array.isArray(value)

const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value)

const text = (value: unknown) =>
  typeof value === "string" ? value : value == null ? "" : String(value)

/**
 * As marcas de `order.metadata.payment_flags`, sem confiar no formato: um
 * valor que não é lista não mostra nada, e cada marca sai com `detail` objeto
 * e textos em `type`, `mp_order_id` e `at`.
 */
export function readPaymentFlags(metadata: unknown): PaymentFlag[] {
  const flags = isRecord(metadata) ? metadata.payment_flags : undefined
  if (!Array.isArray(flags)) {
    return []
  }
  return flags.filter(isRecord).map((flag) => ({
    type: text(flag.type) as PaymentFlag["type"],
    mp_order_id: text(flag.mp_order_id),
    detail: isRecord(flag.detail) ? flag.detail : {},
    at: text(flag.at),
  }))
}

/** Data e hora da marca, ou vazio quando `at` não é uma data. */
export function formatFlagDate(at: string): string {
  const date = new Date(at)
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })
}

export const formatCents = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

const money = (label: string, cents: unknown) =>
  isNumber(cents) ? [`${label}: ${formatCents(cents)}`] : []

const count = (value: unknown) =>
  isNumber(value) ? value.toLocaleString("pt-BR") : "?"

/** O detalhe de uma marca em linhas legíveis. */
export function describeFlag({ type, detail: raw }: PaymentFlag): string[] {
  const detail: Metadata = isRecord(raw) ? raw : {}
  switch (type) {
    case "acima_do_estoque":
      return (Array.isArray(detail.items) ? detail.items : [])
        .filter(isRecord)
        .map(
          (item) =>
            `${text(item.sku) || text(item.variant_id)}: pedido ${count(item.quantity)}, disponível ${count(item.available)}`
        )
    case "total_divergente":
    case "pagamento_em_dobro":
      return [
        ...money("Pago", detail.paid_cents),
        ...money("Carrinho", detail.cart_cents),
      ]
    case "reembolso_no_mp":
    case "contestacao": {
      const status = REFUND_LABELS[detail.status as string]
      // Zero é "valor não informado pelo MP", não um reembolso de R$ 0,00.
      return [
        ...(status ? [status] : []),
        ...money("Valor devolvido", detail.amount_cents || undefined),
      ]
    }
    default:
      return []
  }
}
