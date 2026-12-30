import {
  describeFlag,
  formatCents,
  PAYMENT_FLAG_LABELS as ADMIN_LABELS,
} from "../../admin/lib/payment-flags"
import { PAYMENT_FLAG_LABELS } from "../mercadopago/flags"

/** O Intl separa "R$" do número com um espaço não quebrável. */
const plain = (lines: string[]) => lines.map((line) => line.replace(/\s/g, " "))

const flag = (type: string, detail: Record<string, unknown>) => ({
  type: type as keyof typeof ADMIN_LABELS,
  mp_order_id: "ORD_A",
  detail,
  at: "2026-01-01T00:00:00.000Z",
})

describe("marcas de pagamento no admin", () => {
  it("usa os mesmos rótulos do backend", () => {
    expect(ADMIN_LABELS).toEqual(PAYMENT_FLAG_LABELS)
  })

  it("formata centavos em reais", () => {
    expect(plain([formatCents(123456), formatCents(5), formatCents(0)])).toEqual([
      "R$ 1.234,56",
      "R$ 0,05",
      "R$ 0,00",
    ])
  })

  it("mostra itens, pedido e disponível acima do estoque", () => {
    const items = [
      { variant_id: "variant_1", sku: "FIC-CAIXA-1", quantity: 1200, available: 3 },
      { variant_id: "variant_2", sku: null, quantity: 2, available: -1 },
    ]
    expect(describeFlag(flag("acima_do_estoque", { items }))).toEqual([
      "FIC-CAIXA-1: pedido 1.200, disponível 3",
      "variant_2: pedido 2, disponível -1",
    ])
  })

  it("mostra os valores pago e do carrinho", () => {
    const detail = { paid_cents: 900, cart_cents: 1000 }
    expect(plain(describeFlag(flag("total_divergente", detail)))).toEqual([
      "Pago: R$ 9,00",
      "Carrinho: R$ 10,00",
    ])
    expect(plain(describeFlag(flag("pagamento_em_dobro", { paid_cents: 900 })))).toEqual([
      "Pago: R$ 9,00",
    ])
  })

  it("mostra o reembolso e a contestação em português", () => {
    const partial = { status: "partially_refunded", amount_cents: 250 }
    expect(plain(describeFlag(flag("reembolso_no_mp", partial)))).toEqual([
      "Reembolso parcial",
      "Valor devolvido: R$ 2,50",
    ])
    const charged = { status: "charged_back", amount_cents: 0 }
    expect(describeFlag(flag("contestacao", charged))).toEqual([
      "Pagamento contestado",
    ])
  })
})
