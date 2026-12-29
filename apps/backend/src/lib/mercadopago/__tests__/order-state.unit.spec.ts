import {
  isApproved,
  isOpen,
  paidBaseCents,
  refundedCents,
  refundedState,
  sessionStatusFor,
  toCents,
} from "../order-state"
import type { MpOrder } from "../types"

const order = (patch: Partial<MpOrder> = {}): MpOrder => ({
  id: "ORD1",
  status: "created",
  status_detail: "created",
  external_reference: "cart_01ABC",
  total_amount: "100.00",
  ...patch,
})

const payment = (amount: string, status: string, paid_amount?: string) => ({
  id: "PAY1",
  amount,
  paid_amount,
  status,
  status_detail: status,
})

describe("order-state", () => {
  it("compares totals in cents", () => {
    expect(toCents(0.1 + 0.2)).toBe(toCents(0.3))
    expect(toCents("123.40")).toBe(12340)
  })

  it.each([
    ["processed", "accredited", true],
    ["processed", "partially_refunded", false],
    ["action_required", "accredited", false],
    ["created", "created", false],
  ])("isApproved de %s/%s é %p", (status, status_detail, expected) => {
    expect(isApproved(order({ status, status_detail }))).toBe(expected)
  })

  it.each([
    ["created", true],
    ["action_required", true],
    ["processing", false],
    ["processed", false],
    ["canceled", false],
  ])("isOpen de %s é %p", (status, expected) => {
    expect(isOpen(order({ status }))).toBe(expected)
  })

  it("soma o amount só dos pagamentos processed", () => {
    const paid = order({
      transactions: {
        payments: [
          payment("100.00", "processed", "112.00"),
          payment("5.00", "failed"),
        ],
      },
    })

    expect(paidBaseCents(paid)).toBe(10000)
  })

  it("é zero sem pagamentos", () => {
    expect(paidBaseCents(order())).toBe(0)
  })

  it("o valor reembolsado soma os reembolsos da Order", () => {
    const partial = order({
      status: "processed",
      status_detail: "partially_refunded",
      transactions: {
        payments: [payment("100.00", "processed")],
        refunds: [
          { id: "REF1", transaction_id: "PAY1", amount: "20.50", status: "processed" },
          { id: "REF2", transaction_id: "PAY1", amount: "4.50", status: "processed" },
        ],
      },
    })

    expect(refundedCents(partial)).toBe(2500)
  })

  it("sem a lista de reembolsos, o estorno total vale o pagamento", () => {
    const refunded = order({
      status: "refunded",
      status_detail: "refunded",
      transactions: {
        payments: [payment("100.00", "refunded", "112.00"), payment("5.00", "failed")],
      },
    })

    expect(refundedCents(refunded)).toBe(10000)
    expect(refundedCents(order())).toBe(0)
  })

  it.each([
    ["created", "created", "pending"],
    ["action_required", "waiting_transfer", "pending"],
    ["processing", "in_process", "pending"],
    ["processed", "accredited", "authorized"],
    ["processed", "partially_refunded", "authorized"],
    ["canceled", "canceled", "canceled"],
    ["expired", "expired", "canceled"],
    ["refunded", "refunded", "canceled"],
    ["charged_back", "settled", "canceled"],
    ["failed", "failed", "error"],
  ])("sessionStatusFor de %s/%s é %s", (status, status_detail, expected) => {
    expect(sessionStatusFor(order({ status, status_detail }))).toBe(expected)
  })

  it.each([
    ["refunded", "refunded", "refunded"],
    ["processed", "partially_refunded", "partially_refunded"],
    ["charged_back", "in_process", "charged_back"],
    ["processed", "accredited", null],
    ["canceled", "canceled", null],
  ])("refundedState de %s/%s é %p", (status, status_detail, expected) => {
    expect(refundedState(order({ status, status_detail }))).toBe(expected)
  })
})
