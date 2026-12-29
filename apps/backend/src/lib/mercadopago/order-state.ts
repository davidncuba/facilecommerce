import type { MpOrder } from "./types"

export function toCents(value: number | string): number {
  return Math.round(Number(value) * 100)
}

export function isApproved(o: MpOrder): boolean {
  return o.status === "processed" && o.status_detail === "accredited"
}

export function isOpen(o: MpOrder): boolean {
  return o.status === "created" || o.status === "action_required"
}

export function refundedState(
  o: MpOrder
): "refunded" | "partially_refunded" | "charged_back" | null {
  if (o.status === "refunded" || o.status === "charged_back") {
    return o.status
  }
  return o.status_detail === "partially_refunded" ? "partially_refunded" : null
}

export function sessionStatusFor(
  o: MpOrder
): "pending" | "authorized" | "canceled" | "error" {
  // O reembolso parcial é de um pagamento que foi aprovado e continua valendo.
  if (isApproved(o) || refundedState(o) === "partially_refunded") {
    return "authorized"
  }
  switch (o.status) {
    case "canceled":
    case "expired":
    case "refunded":
    case "charged_back":
      return "canceled"
    case "failed":
      return "error"
    default:
      // Estado intermediário ou desconhecido: nada é decidido ainda.
      return "pending"
  }
}

/** Valor-base pago: `paid_amount` inclui os juros do parcelamento. */
export function paidBaseCents(o: MpOrder): number {
  return (o.transactions?.payments ?? [])
    .filter((payment) => payment.status === "processed")
    .reduce((total, payment) => total + toCents(payment.amount), 0)
}

/** Pagamentos que entraram e depois foram devolvidos ou contestados. */
const RETURNED_PAYMENT_STATUSES = ["processed", "refunded", "charged_back"]

/**
 * Valor devolvido (ou contestado) da Order: a soma dos reembolsos dela, ou,
 * sem essa lista, o valor-base dos pagamentos que entraram.
 */
export function refundedCents(o: MpOrder): number {
  const refunds = o.transactions?.refunds ?? []
  if (refunds.length) {
    return refunds
      .filter((refund) => refund.status !== "failed" && refund.status !== "rejected")
      .reduce((total, refund) => total + toCents(refund.amount), 0)
  }
  if (!refundedState(o) || refundedState(o) === "partially_refunded") {
    return 0
  }
  return (o.transactions?.payments ?? [])
    .filter((payment) => RETURNED_PAYMENT_STATUSES.includes(payment.status))
    .reduce((total, payment) => total + toCents(payment.amount), 0)
}
