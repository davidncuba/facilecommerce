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
import type {
  FreightContext,
  FreightRecord,
  HonoredReason,
} from "../../lib/melhorenvio/types"
import { freightKey } from "../../lib/shipping/freight-context"
import { loadFreightContext } from "../../lib/shipping/load-freight-context"
import { MELHORENVIO_PROVIDER_ID } from "../../modules/melhorenvio-fulfillment"
import { describeExternalError } from "../../lib/log/safe-error"

const NO_RECORD =
  "Não encontramos o frete deste pedido. Escolha a entrega de novo."

type StoredData = { freight: FreightRecord; freight_key: string }

/**
 * O Medusa mescla o `data` do método na gravação: uma chave omitida fica com o
 * valor antigo. Sem valor honrado, as três vão como `null`.
 */
const NOT_HONORED = {
  honored: null,
  honored_reason: null,
  current_quote: null,
} as const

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

type Method = Awaited<ReturnType<typeof melhorEnvioMethods>>[number]

const logger = (container: MedusaContainer) =>
  container.resolve(ContainerRegistrationKeys.LOGGER)

// A mensagem de um erro do Melhor Envio (ou de um workflow) pode ter o endereço.
const reasonOf = describeExternalError

/** O registro gravado por `validateFulfillmentData`, se houver. */
const storedData = (method: Method): StoredData | null =>
  method.data.freight && method.data.freight_key
    ? (method.data as StoredData)
    : null

/**
 * O registro do serviço pela cotação do carrinho como está agora: a do cache
 * ou uma nova. `undefined` se não há como cotar.
 */
async function currentRecord(
  container: MedusaContainer,
  cartId: string,
  method: Method,
  context: FreightContext
): Promise<FreightRecord | undefined> {
  const cached = () => {
    const quote = latestQuoteForCart(cartId)
    return quote?.key === context.cache_key && quote.result.ok
      ? quote
      : undefined
  }
  let quote = cached()
  if (!quote) {
    await calculateShippingOptionsPricesWorkflow(container).run({
      input: {
        cart_id: cartId,
        shipping_options: [{ id: method.option_id, data: {} }],
      },
    })
    quote = cached()
  }
  if (!quote) {
    return undefined
  }
  const { production_days } = context
  return (
    freightRecord({ ...quote, production_days }, method.service_id) ?? undefined
  )
}

const saveData = (
  container: MedusaContainer,
  method: Method,
  data: StoredData
) =>
  container
    .resolve(Modules.CART)
    .updateShippingMethods([{ id: method.id, data }])

/**
 * Antes de criar a sessão de pagamento, que fixa o valor: o recálculo do Medusa
 * muda o valor do método, mas não o `data`, e aqui o registro passa a descrever
 * o carrinho e o valor que serão pagos. Falha não impede o pagamento.
 */
export async function freezeFreightRecords(
  container: MedusaContainer,
  cartId: string
) {
  try {
    const methods = await melhorEnvioMethods(container, cartId)
    if (!methods.length) {
      return
    }
    const context = (await loadFreightContext(container, cartId))?.context
    if (!context?.request) {
      return
    }
    for (const method of methods) {
      const stored = storedData(method)
      if (
        !stored ||
        (stored.freight_key === context.cache_key &&
          stored.freight.charged_price === method.amount)
      ) {
        continue
      }
      const current = await currentRecord(container, cartId, method, context)
      if (current) {
        await saveData(container, method, {
          freight: {
            ...current,
            charged_price: method.amount,
            free_shipping: method.amount === 0,
            ...NOT_HONORED,
          },
          freight_key: context.cache_key,
        })
      }
    }
  } catch (error) {
    logger(container).warn(
      `Frete: registro do carrinho ${cartId} não atualizado antes do pagamento: ${reasonOf(error)}`
    )
  }
}

/**
 * O registro que vai para o pedido. Se a cotação atual confirma o valor do
 * método, é o dela. Se não, o valor pago é mantido e o motivo fica anotado.
 */
async function completionData(
  container: MedusaContainer,
  cartId: string,
  method: Method,
  stored: StoredData
): Promise<StoredData> {
  let context: FreightContext | undefined
  let current: FreightRecord | undefined
  try {
    context = (await loadFreightContext(container, cartId))?.context
    if (context?.request) {
      current = await currentRecord(container, cartId, method, context)
    }
  } catch (error) {
    logger(container).warn(
      `Frete: carrinho ${cartId} concluído sem cotação atual: ${reasonOf(error)}`
    )
  }
  if (current?.charged_price === method.amount) {
    return {
      freight: { ...current, ...NOT_HONORED },
      freight_key: context!.cache_key,
    }
  }

  let reason: HonoredReason = "price_changed"
  if (!current) {
    reason = "melhorenvio_unavailable"
  } else if (method.amount === 0 && !context!.free_shipping) {
    reason = "rule_ended"
  }

  // O registro gravado descreve o envio se origem, destino e volumes são os
  // mesmos, com ou sem frete grátis.
  const request = context?.request
  const sameShipment =
    !!request &&
    [true, false].some(
      (free) => freightKey(request, free) === stored.freight_key
    )
  const fallback = {
    ...stored.freight,
    volumes: request?.volumes ?? stored.freight.volumes,
  }
  const base = sameShipment ? stored.freight : (current ?? fallback)
  return {
    freight: {
      ...base,
      charged_price: method.amount,
      free_shipping: method.amount === 0,
      honored: true,
      honored_reason: reason,
      current_quote: current
        ? {
            real_price: current.real_price,
            carrier_days: current.carrier_days,
            total_days: current.total_days,
          }
        : null,
    },
    freight_key:
      base === current ? context!.cache_key : stored.freight_key,
  }
}

/**
 * Na conclusão, que vem depois do pagamento: mudança de frete nunca recusa o
 * pedido, o valor pago é honrado. Só recusa o método sem registro do servidor.
 */
export async function syncFreightRecords(
  container: MedusaContainer,
  cartId: string
) {
  for (const method of await melhorEnvioMethods(container, cartId)) {
    const stored = storedData(method)
    if (!stored) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, NO_RECORD)
    }
    try {
      await saveData(
        container,
        method,
        await completionData(container, cartId, method, stored)
      )
    } catch (error) {
      logger(container).error(
        `Frete: registro do carrinho ${cartId} não atualizado na conclusão: ${reasonOf(error)}`
      )
    }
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
  try {
    await copyRecords(container, cartId)
  } catch (error) {
    // Já pago: o pedido sai com o registro anterior.
    logger(container).error(
      `Frete: registro não copiado para o pedido do carrinho ${cartId}: ${reasonOf(error)}`
    )
  }
}

async function copyRecords(container: MedusaContainer, cartId: string) {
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
