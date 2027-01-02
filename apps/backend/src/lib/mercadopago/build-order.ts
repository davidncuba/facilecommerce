import { toCents } from "./order-state"
import type { MpCreateOrderBody, MpPayerExtras } from "./types"

/** Marca da loja na Order: vem do perfil (`mercadoPago`). */
export type MpOrderBrand = {
  itemTitle: string
  categoryId: string
  statementDescriptor?: string
}

export function buildCheckoutOrder(input: {
  cartId: string
  amount: number
  email: string
  storeUrl: string
  brand: MpOrderBrand
  payer?: MpPayerExtras
  itemDescription?: string
  registrationDate?: string
  /**
   * Sem o que vem do comprador (nome, documento, telefone, descrição, data de
   * cadastro): a segunda tentativa quando o MP recusa a Order. 3DS, fatura e
   * categoria são da loja e ficam: o comprador não pode desligá-los.
   */
  plain?: boolean
}): MpCreateOrderBody {
  // Mesmo arredondamento da comparação com o valor pago.
  const amount = (toCents(input.amount) / 100).toFixed(2)
  const returnUrl = `${input.storeUrl}/checkout/retorno?resultado=`
  const { brand } = input

  // Um item só com o total: a soma dos itens precisa bater com o total, e o
  // frete e as faixas de atacado tornam a divisão arriscada.
  const item: MpCreateOrderBody["items"][number] = {
    title: brand.itemTitle,
    quantity: 1,
    unit_price: amount,
    category_id: brand.categoryId,
  }
  if (input.itemDescription && !input.plain) {
    item.description = input.itemDescription
  }

  const body: MpCreateOrderBody = {
    type: "online",
    processing_mode: "manual",
    capture_mode: "automatic_async",
    external_reference: input.cartId,
    total_amount: amount,
    // PIX vale por 1 dia.
    expiration_time: "P1D",
    payer: input.plain ? { email: input.email } : { ...input.payer, email: input.email },
    items: [item],
    config: {
      online: {
        success_url: `${returnUrl}aprovado`,
        pending_url: `${returnUrl}pendente`,
        failure_url: `${returnUrl}falha`,
        auto_return: "all",
      },
      // Sem boleto. As parcelas sem juros são configuradas na conta do MP.
      payment_method: { max_installments: 12, not_allowed_types: ["ticket"] },
    },
  }
  // 3DS só quando o MP vê risco; a responsabilidade pela contestação passa à
  // bandeira.
  body.config.online.transaction_security = {
    validation: "on_fraud_risk",
    liability_shift: "required",
  }
  if (brand.statementDescriptor) {
    body.config.statement_descriptor = brand.statementDescriptor
  }
  if (input.registrationDate && !input.plain) {
    body.additional_info = { "payer.registration_date": input.registrationDate }
  }
  return body
}
