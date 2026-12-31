import type {
  MedusaResponse,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { listShippingOptionsForCartWithPricingWorkflow } from "@medusajs/medusa/core-flows"
import {
  freightRecord,
  latestQuoteForCart,
} from "../../../../../lib/melhorenvio/quote-cache"
import { loadFreightContext } from "../../../../../lib/shipping/load-freight-context"
import { MELHORENVIO_PROVIDER_ID } from "../../../../../modules/melhorenvio-fulfillment"

type Status = "ok" | "unavailable" | "no_service" | "missing_data" | "no_address"

/**
 * As opções de entrega do carrinho com preço e prazo, lidos da mesma cotação
 * que o Medusa usa para cobrar.
 */
export async function GET(req: MedusaStoreRequest, res: MedusaResponse) {
  const cartId = req.params.id
  const freight = await loadFreightContext(req.scope, cartId)
  if (!freight) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Carrinho ${cartId} não encontrado.`
    )
  }
  const { context, has_address } = freight
  const answer = (status: Status, options: object[] = []) =>
    res.json({ status, production_days: context.production_days, options })

  if (!has_address) {
    return answer("no_address")
  }
  if (context.missing_variant_ids.length) {
    return answer("missing_data")
  }
  if (!context.request) {
    return answer("no_service")
  }

  const { result } = await listShippingOptionsForCartWithPricingWorkflow(
    req.scope
  ).run({ input: { cart_id: cartId, is_return: false } })
  const listed = (result as any[]).filter(
    (option) => option.provider_id === MELHORENVIO_PROVIDER_ID
  )
  if (!listed.length) {
    return answer("no_service")
  }

  // Cotação de outro estado do carrinho não vale.
  const quote = latestQuoteForCart(cartId)
  if (quote?.key !== context.cache_key || !quote.result.ok) {
    return answer("unavailable")
  }

  const options = listed.flatMap((option) => {
    const serviceId = Number(option.data?.service_id)
    // Opção sem preço, ou de serviço que saiu do perfil, não aparece.
    if (
      option.amount === undefined ||
      option.amount === null ||
      !context.request!.services.includes(serviceId)
    ) {
      return []
    }
    const record = freightRecord(
      { ...quote, production_days: context.production_days },
      serviceId
    )
    return record
      ? [
          {
            shipping_option_id: option.id as string,
            name: option.name as string,
            carrier: record.carrier,
            amount: Number(option.amount),
            real_amount: record.real_price,
            free: record.free_shipping,
            carrier_days: record.carrier_days,
            total_days: record.total_days,
          },
        ]
      : []
  })
  answer(options.length ? "ok" : "no_service", options)
}
