import {
  configureStoreSearch,
  defineMiddlewares,
  validateAndTransformBody,
  validateAndTransformQuery,
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from '@medusajs/framework/http'
import { itemsDescription, mpPayerFrom } from '../lib/mercadopago/payer'
import { createFindParams } from '@medusajs/medusa/api/utils/validators'
import {
  attributeOptionSwapSchema,
  attributeValueInputSchema,
  attributeValueQuerySchema,
  attributeValueUpdateSchema,
  productSpecsInputSchema,
} from '../modules/product-specs/validation'
import {
  applyToAllBodySchema,
  overridesBodySchema,
  overridesQuerySchema,
  storeVariantsQuerySchema,
  tiersBodySchema,
} from '../modules/wholesale/validation'
import {
  customQuoteInputSchema,
  customQuoteQuerySchema,
  customQuoteStatusSchema,
} from '../modules/custom-quote/validation'
import { freeShippingRuleSchema } from '../modules/free-shipping/validation'
import { resendEmailSchema } from '../lib/email/validation'
import { loadCurrentStoreProfile } from '../lib/store-profile'
import { clientIp, hitRateLimit } from '../lib/rate-limit'
import {
  checkAttributeOptions,
  loadOptionsWithValues,
} from '../lib/product-specs/load'
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from '@medusajs/framework/utils'
import type { IProductModuleService } from '@medusajs/framework/types'
import { MERCADOPAGO_PROVIDER_ID } from '../modules/mercadopago-payment'
import { RECEBIDO, stripReservedMetadata } from '../lib/mercadopago/flags'
import { recordCollectionOrderRefs } from '../lib/mercadopago/order-refs'
import { freezeFreightRecords } from '../workflows/freight/sync-freight-record'
import { reportingErrorHandler } from '../lib/observability/sentry'

// Responde direto: o tratador de erros do Medusa troca a mensagem dos erros
// CONFLICT (409) por um texto padrão.
function requireWholesale(
  _req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
) {
  if (!loadCurrentStoreProfile().features.wholesale) {
    res.status(409).json({
      type: 'conflict',
      message: 'Atacado desligado para esta loja.',
    })
    return
  }
  next()
}

// Cada CEP novo vira uma chamada a um serviço de terceiros.
const CEP_RATE_LIMIT = { limit: 30, windowSeconds: 10 * 60 }

async function limitCepLookups(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
) {
  if (await hitRateLimit(`rl:cep:${clientIp(req)}`, CEP_RATE_LIMIT)) {
    res.status(429).json({
      message:
        'Muitas consultas em pouco tempo. Tente de novo em alguns minutos.',
    })
    return
  }
  next()
}

// Cada cotação nova vira uma chamada ao Melhor Envio. Um balde por rota. A
// leitura da loja conta também o que vem do cache, e uma compra normal a repete
// a cada mudança do carrinho: o limite dela é maior que o do cálculo avulso.
const FREIGHT_READ_LIMIT = { limit: 120, windowSeconds: 10 * 60 }
const FREIGHT_CALC_LIMIT = { limit: 30, windowSeconds: 10 * 60 }

const limitFreight =
  (bucket: string, rule: typeof FREIGHT_READ_LIMIT) =>
  async (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
    if (await hitRateLimit(`rl:${bucket}:${clientIp(req)}`, rule)) {
      res.status(429).json({
        message:
          'Muitas consultas em pouco tempo. Tente de novo em alguns minutos.',
      })
      return
    }
    next()
  }

// A rota de sync reconcilia com a API do MP a cada chamada.
const MERCADOPAGO_SYNC_RATE_LIMIT = { limit: 20, windowSeconds: 60 }

async function limitMercadoPagoSync(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
) {
  if (await hitRateLimit(`rl:mp-sync:${clientIp(req)}`, MERCADOPAGO_SYNC_RATE_LIMIT)) {
    res.status(429).json({
      message: 'Muitas consultas em pouco tempo. Tente de novo em instantes.',
    })
    return
  }
  next()
}

/**
 * Um carrinho pago que não virou pedido ("Pagamentos sem pedido") não aceita
 * outro pagamento, de nenhum provider: o dono entra em contato. Responde
 * direto, como `requireWholesale`, para a mensagem chegar à loja.
 */
async function refuseReceivedCart(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
) {
  try {
    const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
    const {
      data: [link],
    } = await query.graph({
      entity: 'cart_payment_collection',
      fields: ['cart.metadata'],
      filters: { payment_collection_id: req.params.id },
    })
    if (link?.cart?.metadata?.payment_received) {
      res.status(409).json({ type: 'conflict', message: RECEBIDO })
      return
    }
    next()
  } catch (error) {
    next(error)
  }
}

/**
 * A Store API repassa o `data` da sessão ao provider. Para o Mercado Pago, o
 * comprador não escolhe nada dele: `cart_id` e `email` vêm do carrinho ligado
 * à coleção de pagamento, e o resto (`mp_order_id`, `adopt_token`,
 * `session_id`...) é descartado. Sem isso, uma Order paga poderia ser
 * reaproveitada em outro carrinho.
 */
/**
 * O que o antifraude do MP usa, tirado do carrinho: o comprador (nome,
 * CPF/CNPJ, telefone da entrega), os produtos e, com conta, a data de cadastro.
 */
function mercadoPagoBuyerData(cart: any): Record<string, unknown> {
  const createdAt = cart?.customer?.has_account ? cart.customer.created_at : undefined
  const registered = createdAt ? new Date(createdAt) : undefined
  return {
    payer: mpPayerFrom(cart?.metadata?.buyer, cart?.shipping_address?.phone),
    item_description: itemsDescription(Array.isArray(cart?.items) ? cart.items : []),
    registration_date:
      registered && !Number.isNaN(registered.getTime()) ? registered.toISOString() : undefined,
  }
}

async function protectMercadoPagoSession(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction
) {
  try {
    const body = req.body as { provider_id?: unknown; data?: unknown } | undefined
    if (body?.provider_id !== MERCADOPAGO_PROVIDER_ID) {
      return next()
    }
    const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
    const {
      data: [link],
    } = await query.graph({
      entity: 'cart_payment_collection',
      fields: ['cart_id'],
      filters: { payment_collection_id: req.params.id },
    })
    const cartId: string | undefined = link?.cart_id
    let data: Record<string, unknown> = { cart_id: cartId, email: undefined }
    if (cartId) {
      const {
        data: [cart],
      } = await query.graph({
        entity: 'cart',
        fields: [
          'email',
          'metadata',
          'shipping_address.phone',
          'items.title',
          'items.quantity',
          'customer.has_account',
          'customer.created_at',
        ],
        filters: { id: cartId },
      })
      data = { cart_id: cartId, email: cart?.email ?? undefined, ...mercadoPagoBuyerData(cart) }
    }

    // Lista branca: nada do `data` enviado chega ao provider. O core põe o
    // próprio `session_id` (o id da sessão nova) depois deste middleware.
    // A ordem em relação à validação do core não é garantida: troca nos dois.
    body.data = data
    const validated = req.validatedBody as { data?: unknown } | undefined
    if (validated && typeof validated === 'object') {
      validated.data = data
    }
    next()
  } catch (error) {
    next(error)
  }
}

/**
 * Depois que o core cria (ou atualiza) a sessão, e antes da resposta, guarda a
 * Order do MP dela com o carrinho. O core apaga a sessão quando o total do
 * carrinho muda; sem este registro, uma Order já paga nessa hora só seria
 * achada pelo webhook. Uma falha ao guardar vai ao log e a resposta segue.
 */
function recordMercadoPagoOrderRefs(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
) {
  const send = res.json.bind(res)
  res.json = ((body: unknown) => {
    if (res.statusCode >= 400) {
      return send(body)
    }
    recordCollectionOrderRefs(req.scope, req.params.id).finally(() => send(body))
    return res
  }) as typeof res.json
  next()
}

/** A sessão fixa o valor a pagar: o registro do frete acompanha esse valor. */
async function freezeFreight(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction
) {
  try {
    const {
      data: [link],
    } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: 'cart_payment_collection',
      fields: ['cart_id'],
      filters: { payment_collection_id: req.params.id },
    })
    if (link?.cart_id) {
      await freezeFreightRecords(req.scope, link.cart_id)
    }
    next()
  } catch (error) {
    next(error)
  }
}

/**
 * `payment_flags` e `payment_received` só o servidor escreve. O core copia o
 * `metadata` do carrinho para o pedido, então um valor enviado pela Store API
 * viraria marca no admin ou tiraria o bloqueio de um carrinho já pago. O resto
 * do `metadata` (o comprador, por exemplo) passa como veio.
 */
function stripReservedCartMetadata(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction
) {
  // A ordem em relação à validação do core não é garantida: tira dos dois.
  for (const body of [req.body, req.validatedBody] as
    | ({ metadata?: unknown } | undefined)[]) {
    if (!body) continue
    // `metadata: null` apagaria o metadata inteiro, chaves do servidor incluídas.
    if (body.metadata === null) delete body.metadata
    else stripReservedMetadata(body.metadata)
  }
  next()
}

type CheckedOption = {
  title: string
  // `id` é `body:<caminho>` para um valor do corpo, ou o id de um valor gravado.
  values: { id: string; value: string }[]
}

const BODY = 'body:'

const optionsById = async (req: MedusaRequest, ids: string[]) =>
  new Map(
    (await loadOptionsWithValues(req.scope, ids)).map((option) => [option.id, option])
  )

const setAtPath = (target: unknown, path: string, value: string) => {
  const keys = path.split('.')
  const last = keys.pop()!
  const parent = keys.reduce<any>((node, key) => node?.[key], target)
  if (parent && typeof parent === 'object' && last in parent) {
    parent[last] = value
  }
}

/**
 * Confere as opções Cor/Visor de um pedido que não passa pelos hooks de
 * `workflows/hooks/validate-attribute-options.ts`. Um valor que só difere do
 * rótulo da lista é trocado pelo rótulo: no corpo (cru e validado, pois a
 * ordem em relação à validação do core não é garantida) ou, se já gravado,
 * pelo módulo Product. Essa troca não é desfeita se o pedido falhar depois, o
 * que só deixa o valor com o rótulo certo.
 */
async function enforceAttributeOptions(req: MedusaRequest, options: CheckedOption[]) {
  const result = await checkAttributeOptions(req.scope, options)
  if ('message' in result) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, result.message)
  }
  for (const { id, value } of result.renames) {
    if (id.startsWith(BODY)) {
      setAtPath(req.body, id.slice(BODY.length), value)
      setAtPath(req.validatedBody, id.slice(BODY.length), value)
    } else {
      await req.scope
        .resolve<IProductModuleService>(Modules.PRODUCT)
        .updateProductOptionValues(id, { value })
    }
  }
}

const isText = (value: unknown): value is string => typeof value === 'string'

/** `POST /admin/product-options/:id/values/:value_id` roda um workflow sem hooks. */
async function checkOptionValueUpdate(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction
) {
  try {
    const value = (req.body as { value?: unknown } | undefined)?.value
    const option = (await optionsById(req, [req.params.id])).get(req.params.id)
    if (isText(value) && option) {
      await enforceAttributeOptions(req, [
        { title: option.title, values: [{ id: `${BODY}value`, value }] },
      ])
    }
    next()
  } catch (error) {
    next(error)
  }
}

/**
 * `POST /admin/products/:id/options/batch` roda um workflow sem hooks. Confere
 * as opções criadas, as já gravadas que forem ligadas e os valores novos.
 */
async function checkProductOptionsBatch(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction
) {
  try {
    const body = (req.body ?? {}) as { add?: unknown[]; update?: unknown[] }
    const add = Array.isArray(body.add) ? body.add : []
    const update = Array.isArray(body.update) ? body.update : []
    const linked = add.flatMap((item: any) =>
      isText(item) ? [{ id: item }] : isText(item?.id) ? [item] : []
    )
    const saved = await optionsById(req, [
      ...linked.map((item) => item.id),
      ...update.flatMap((item: any) =>
        isText(item?.product_option_id) ? [item.product_option_id] : []
      ),
    ])

    const options: CheckedOption[] = []
    add.forEach((item: any, i) => {
      if (isText(item?.title) && Array.isArray(item.values)) {
        options.push({
          title: item.title,
          values: item.values.flatMap((value: unknown, j: number) =>
            isText(value) ? [{ id: `${BODY}add.${i}.values.${j}`, value }] : []
          ),
        })
      }
    })
    for (const item of linked as { id: string; value_ids?: unknown }[]) {
      const option = saved.get(item.id)
      if (option) {
        const ids = Array.isArray(item.value_ids) ? item.value_ids : null
        options.push({
          title: option.title,
          values: option.values.filter((v) => !ids || ids.includes(v.id)),
        })
      }
    }
    // Em `update.add`, um texto é o id de um valor já gravado da opção e
    // `{ value }` cria um valor novo.
    update.forEach((item: any, i) => {
      const option = saved.get(item?.product_option_id)
      if (option && Array.isArray(item.add)) {
        const linkedIds = item.add.filter(isText)
        options.push({
          title: option.title,
          values: [
            ...option.values.filter((v) => linkedIds.includes(v.id)),
            ...item.add.flatMap((value: any, j: number) =>
              isText(value?.value)
                ? [{ id: `${BODY}update.${i}.add.${j}.value`, value: value.value }]
                : []
            ),
          ],
        })
      }
    })
    const created = add.map((item: any) =>
      Array.isArray(item?.values) ? [...item.values] : []
    )
    await enforceAttributeOptions(req, options)
    // `ranks` de uma opção criada é indexado pelo valor: segue a troca.
    for (const target of [req.body, req.validatedBody] as any[]) {
      target?.add?.forEach((item: any, i: number) => {
        if (item?.ranks && typeof item.ranks === 'object') {
          item.ranks = Object.fromEntries(
            Object.entries(item.ranks).map(([value, rank]) => {
              const j = created[i]?.indexOf(value) ?? -1
              return [j >= 0 ? item.values[j] : value, rank]
            })
          )
        }
      })
    }
    next()
  } catch (error) {
    next(error)
  }
}

/** Opções que `option_ids` liga ao produto e que ele ainda não tem. */
async function newlyLinkedOptions(
  req: MedusaRequest,
  productId: string,
  optionIds: unknown
): Promise<CheckedOption[]> {
  if (!Array.isArray(optionIds) || !optionIds.length) {
    return []
  }
  const { data } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: 'product',
    fields: ['options.id'],
    filters: { id: productId },
  })
  const current = new Set((data[0]?.options ?? []).map((option: any) => option.id))
  const added = optionIds.filter((id) => isText(id) && !current.has(id))
  return loadOptionsWithValues(req.scope, added)
}

/**
 * `POST /admin/products/:id` e as alterações de `POST /admin/products/batch`
 * só mudam opções ligando outras (`option_ids`; o corpo não aceita `options`
 * desde a 2.16). Confere só as opções novas no produto: uma edição qualquer
 * de um produto com valor antigo fora da lista continua possível.
 */
async function checkProductOptionLinks(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction
) {
  try {
    const body = (req.body ?? {}) as Record<string, any>
    // `/admin/products/:id` também casa com `/admin/products/batch`.
    const single = req.params.id && req.params.id !== 'batch'
    const updates: { id?: unknown; option_ids?: unknown }[] = single
      ? [{ ...body, id: req.params.id }]
      : Array.isArray(body.update)
        ? body.update
        : []
    const options: CheckedOption[] = []
    for (const update of updates) {
      if (isText(update?.id)) {
        options.push(...(await newlyLinkedOptions(req, update.id, update.option_ids)))
      }
    }
    await enforceAttributeOptions(req, options)
    next()
  } catch (error) {
    next(error)
  }
}

export default defineMiddlewares({
  errorHandler: reportingErrorHandler,
  routes: [
    // The product index declares filterable `status` and `sales_channel_ids`, so
    // the route narrows it to published products in the key's sales channels.
    {
      method: ['POST'],
      matcher: '/store/search',
      middlewares: [
        configureStoreSearch({
          allowed_indexes: {
            product: true,
          },
        }),
      ],
    },
    {
      method: ['GET'],
      matcher: '/admin/attribute-values',
      middlewares: [
        validateAndTransformQuery(
          createFindParams({ limit: 100 }).extend(
            attributeValueQuerySchema.shape
          ),
          {
            defaults: ['id', 'kind', 'label', 'slug', 'status'],
            defaultLimit: 100,
            isList: true,
          }
        ),
      ],
    },
    {
      method: ['POST'],
      matcher: '/admin/attribute-values',
      middlewares: [validateAndTransformBody(attributeValueInputSchema)],
    },
    {
      method: ['POST'],
      matcher: '/admin/attribute-values/:id',
      middlewares: [validateAndTransformBody(attributeValueUpdateSchema)],
    },
    {
      method: ['POST'],
      matcher: '/admin/product-options/:id/values/:value_id',
      middlewares: [checkOptionValueUpdate],
    },
    {
      method: ['POST'],
      matcher: '/admin/products/:id/options/batch',
      middlewares: [checkProductOptionsBatch],
    },
    {
      method: ['POST'],
      matcher: '/admin/products/batch',
      middlewares: [checkProductOptionLinks],
    },
    {
      method: ['POST'],
      matcher: '/admin/products/:id',
      middlewares: [checkProductOptionLinks],
    },
    {
      method: ['POST'],
      matcher: '/admin/products/:id/attribute-options',
      middlewares: [validateAndTransformBody(attributeOptionSwapSchema)],
    },
    {
      method: ['POST'],
      matcher: '/admin/products/:id/specs',
      middlewares: [validateAndTransformBody(productSpecsInputSchema)],
    },
    {
      method: ['POST'],
      matcher: '/admin/wholesale/tiers',
      middlewares: [
        requireWholesale,
        validateAndTransformBody(tiersBodySchema),
      ],
    },
    {
      method: ['GET'],
      matcher: '/admin/wholesale/overrides',
      middlewares: [validateAndTransformQuery(overridesQuerySchema, {})],
    },
    {
      method: ['POST'],
      matcher: '/admin/wholesale/overrides/:variant_id',
      middlewares: [
        requireWholesale,
        validateAndTransformBody(overridesBodySchema),
      ],
    },
    {
      method: ['POST'],
      matcher: '/admin/products/:id/wholesale/apply-to-all',
      middlewares: [
        requireWholesale,
        validateAndTransformBody(applyToAllBodySchema),
      ],
    },
    {
      method: ['POST'],
      matcher: '/admin/free-shipping',
      middlewares: [validateAndTransformBody(freeShippingRuleSchema)],
    },
    {
      method: ['GET'],
      matcher: '/store/wholesale/variants',
      middlewares: [validateAndTransformQuery(storeVariantsQuerySchema, {})],
    },
    {
      method: ['GET'],
      matcher: '/store/cep/:cep',
      middlewares: [limitCepLookups],
    },
    {
      method: ['GET'],
      matcher: '/store/carts/:id/freight',
      middlewares: [limitFreight('freight', FREIGHT_READ_LIMIT)],
    },
    {
      method: ['POST'],
      matcher: '/store/shipping-options/:id/calculate',
      middlewares: [limitFreight('freight-calc', FREIGHT_CALC_LIMIT)],
    },
    {
      method: ['POST'],
      matcher: '/store/carts',
      middlewares: [stripReservedCartMetadata],
    },
    {
      method: ['POST'],
      matcher: '/store/carts/:id',
      middlewares: [stripReservedCartMetadata],
    },
    {
      method: ['POST'],
      matcher: '/store/payment-collections/:id/payment-sessions',
      middlewares: [
        refuseReceivedCart,
        freezeFreight,
        protectMercadoPagoSession,
        recordMercadoPagoOrderRefs,
      ],
    },
    {
      method: ['POST'],
      matcher: '/store/payment-collections/:id/payment-sessions/:session_id',
      middlewares: [recordMercadoPagoOrderRefs],
    },
    {
      method: ['POST'],
      matcher: '/store/mercadopago/carts/:id/sync',
      middlewares: [limitMercadoPagoSync],
    },
    {
      method: ['POST'],
      matcher: '/store/custom-quotes',
      middlewares: [validateAndTransformBody(customQuoteInputSchema)],
    },
    {
      method: ['GET'],
      matcher: '/admin/custom-quotes',
      middlewares: [
        validateAndTransformQuery(
          createFindParams({ limit: 20, order: '-created_at' }).extend(
            customQuoteQuerySchema.shape
          ),
          {
            defaults: [
              'id',
              'name',
              'phone',
              'email',
              'company',
              'purpose',
              'approx_measure',
              'quantity',
              'with_brand',
              'desired_date',
              'message',
              'status',
              'created_at',
            ],
            isList: true,
          }
        ),
      ],
    },
    {
      method: ['POST'],
      matcher: '/admin/custom-quotes/:id',
      middlewares: [validateAndTransformBody(customQuoteStatusSchema)],
    },
    {
      method: ['POST'],
      matcher: '/admin/orders/:id/emails/resend',
      middlewares: [validateAndTransformBody(resendEmailSchema)],
    },
  ],
})
