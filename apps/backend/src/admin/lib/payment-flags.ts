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

type OverStockItem = {
  variant_id: string
  sku: string | null
  quantity: number
  available: number
}

export const formatCents = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

const money = (label: string, cents: unknown) =>
  typeof cents === "number" ? [`${label}: ${formatCents(cents)}`] : []

/** O detalhe de uma marca em linhas legíveis. */
export function describeFlag({ type, detail }: PaymentFlag): string[] {
  switch (type) {
    case "acima_do_estoque":
      return ((detail.items ?? []) as OverStockItem[]).map(
        (item) =>
          `${item.sku || item.variant_id}: pedido ${item.quantity.toLocaleString("pt-BR")}, disponível ${item.available.toLocaleString("pt-BR")}`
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
