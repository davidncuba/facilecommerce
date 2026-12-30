import type { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import { calculateShippingOptionsPricesWorkflow } from "@medusajs/medusa/core-flows"
import {
  freightRecord,
  latestQuoteForCart,
} from "../../lib/melhorenvio/quote-cache"
import type { FreightRecord } from "../../lib/melhorenvio/types"
import { loadFreightContext } from "../../lib/shipping/load-freight-context"
import { MELHORENVIO_PROVIDER_ID } from "../../modules/melhorenvio-fulfillment"

const CHANGED =
  "O frete mudou ou não pôde ser conferido. Escolha a entrega de novo."

/** Os métodos de entrega do carrinho que são do Melhor Envio. */
async function melhorEnvioMethods(container: MedusaContainer, cartId: string) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const methods = await container
    .resolve(Modules.CART)
    .listShippingMethods({ cart_id: cartId }, { take: null })
  if (!methods.length) {
    return []
  }
  const { data: options } = await query.graph({
    entity: "shipping_option",
    fields: ["id", "provider_id", "data"],
    filters: { id: methods.map((m) => m.shipping_option_id!) },
  })
  return methods.flatMap((method) => {
    const option = options.find((o) => o.id === method.shipping_option_id)
    return option?.provider_id === MELHORENVIO_PROVIDER_ID
      ? [
          {
            id: method.id,
            option_id: option.id,
            service_id: Number(option.data?.service_id),
            amount: Number(method.amount),
            data: (method.data ?? {}) as {
              freight?: FreightRecord
              freight_key?: string
            },
          },
        ]
      : []
  })
}

/**
 * Antes de concluir o carrinho, deixa o `data` de cada método do Melhor Envio
 * descrevendo a cotação em vigor. O recálculo do Medusa muda o valor do método
 * mas não o `data`. Sem cotação com o mesmo valor do método, recusa.
 */
export async function syncFreightRecords(
  container: MedusaContainer,
  cartId: string
) {
  const methods = await melhorEnvioMethods(container, cartId)
  if (!methods.length) {
    return
  }
  const context = (await loadFreightContext(container, cartId))?.context
  if (!context?.request) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, CHANGED)
  }
  const { cache_key, production_days } = context

  for (const method of methods) {
    const fromCache = () => {
      const quote = latestQuoteForCart(cartId)
      if (quote?.key !== cache_key) {
        return undefined
      }
      const record = freightRecord(
        { ...quote, production_days },
        method.service_id
      )
      return record?.charged_price === method.amount ? record : null
    }
    let record = fromCache()

    // O registro gravado vale se é da mesma cotação e do mesmo valor. Cobre o
    // pagamento que volta depois de o cache vencer, sem chamar de novo.
    const stored = method.data.freight
    if (
      !record &&
      stored &&
      method.data.freight_key === cache_key &&
      stored.charged_price === method.amount
    ) {
      record = {
        ...stored,
        production_days,
        total_days: production_days + stored.carrier_days,
      }
    }

    // Sem cotação guardada para o carrinho atual, cota de novo.
    if (record === undefined) {
      await calculateShippingOptionsPricesWorkflow(container).run({
        input: {
          cart_id: cartId,
          shipping_options: [{ id: method.option_id, data: {} }],
        },
      })
      record = fromCache()
    }
    if (!record) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, CHANGED)
    }
    await container.resolve(Modules.CART).updateShippingMethods([
      { id: method.id, data: { freight: record, freight_key: cache_key } },
    ])
  }
}

/**
 * O pedido é montado com o carrinho lido antes da conferência acima: copia o
 * `data` conferido para os métodos de entrega do pedido recém-criado.
 */
export async function copyFreightRecordsToOrder(
  container: MedusaContainer,
  cartId: string
) {
  const methods = await melhorEnvioMethods(container, cartId)
  if (!methods.length) {
    return
  }
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const {
    data: [link],
  } = await query.graph({
    entity: "order_cart",
    fields: ["order_id"],
    filters: { cart_id: cartId },
  })
  if (!link?.order_id) {
    return
  }
  const {
    data: [order],
  } = await query.graph({
    entity: "order",
    fields: ["shipping_methods.id", "shipping_methods.shipping_option_id"],
    filters: { id: link.order_id },
  })
  const updates = (order?.shipping_methods ?? []).flatMap((shipping: any) => {
    const method = methods.find(
      (m) => m.option_id === shipping.shipping_option_id
    )
    return method ? [{ id: shipping.id as string, data: method.data }] : []
  })
  await container.resolve(Modules.ORDER).updateOrderShippingMethods(updates)
}
