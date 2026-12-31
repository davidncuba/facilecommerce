import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { loadOrderForEmails } from "../../../../../../lib/email/order-emails"
import {
  emailKey,
  sendOrderEmail,
  type SendOrderEmailResult,
} from "../../../../../../lib/email/send-order-email"
import type { ResendEmailInput } from "../../../../../../lib/email/validation"
import { updateOrderEmail } from "../../../../../../lib/order-metadata"

const refuse = (message: string) => {
  throw new MedusaError(MedusaError.Types.INVALID_DATA, message)
}

/**
 * Reenvia um e-mail do cliente, mesmo que já tenha saído. Com `email`, o
 * endereço do pedido é corrigido antes e vale para os próximos e-mails.
 */
export async function POST(
  req: MedusaRequest<ResendEmailInput>,
  res: MedusaResponse
) {
  const orderId = req.params.id
  const { kind, email } = req.validatedBody
  const fulfillmentId =
    kind === "order_shipped" ? req.validatedBody.fulfillment_id : undefined

  // Tudo conferido antes de gravar o endereço: uma recusa não muda o pedido.
  const order = await loadOrderForEmails(req.scope, orderId)
  if (
    kind === "order_shipped" &&
    !(fulfillmentId && order.shippedFulfillmentIds.includes(fulfillmentId))
  ) {
    refuse("Informe um envio registrado deste pedido.")
  }
  if (kind === "order_canceled" && !order.canceled) {
    refuse("O pedido não está cancelado.")
  }
  if (email) {
    await updateOrderEmail(req.scope, orderId, email)
  }

  let result: SendOrderEmailResult
  try {
    result = await sendOrderEmail(req.scope, {
      kind,
      orderId,
      fulfillmentId,
      resend: true,
    })
  } catch {
    // Falha que o evento tentaria de novo (limite do SES, rede): já está gravada.
    const { errors } = await loadOrderForEmails(req.scope, orderId)
    result = {
      status: "failed",
      reason:
        errors[emailKey(kind, orderId, fulfillmentId)]?.reason ??
        "Falha ao enviar o e-mail. Tente de novo.",
    }
  }
  res.json(result)
}
