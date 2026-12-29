import { toCents } from "./order-state"
import type { MpCreateOrderBody } from "./types"

export function buildCheckoutOrder(input: {
  cartId: string
  amount: number
  email: string
  storeUrl: string
}): MpCreateOrderBody {
  // Mesmo arredondamento da comparação com o valor pago.
  const amount = (toCents(input.amount) / 100).toFixed(2)
  const returnUrl = `${input.storeUrl}/checkout/retorno?resultado=`

  return {
    type: "online",
    processing_mode: "manual",
    capture_mode: "automatic_async",
    external_reference: input.cartId,
    total_amount: amount,
    // PIX vale por 1 dia.
    expiration_time: "P1D",
    payer: { email: input.email },
    items: [{ title: "Pedido Yespack", quantity: 1, unit_price: amount }],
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
}
