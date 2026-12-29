import {
  configureStoreSearch,
  defineMiddlewares,
  validateAndTransformBody,
  validateAndTransformQuery,
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from '@medusajs/framework/http'
import { createFindParams } from '@medusajs/medusa/api/utils/validators'
import {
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
import { loadCurrentStoreProfile } from '../lib/store-profile'
import {
  checkAttributeOptions,
  loadOptionsWithValues,
} from '../lib/product-specs/load'
import { MedusaError } from '@medusajs/framework/utils'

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

type CheckedOption = {
  title: string
  // `id` é o caminho do valor no corpo, ou o id de um valor já gravado.
  values: { id: string; value: string }[]
}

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
 * `workflows/hooks/validate-attribute-options.ts`. Valores do corpo que só
 * diferem do rótulo da lista são trocados no corpo (os dois, cru e validado,
 * pois a ordem em relação à validação do core não é garantida). Valores já
 * gravados só são conferidos: trocá-los aqui escaparia da compensação.
 */
async function enforceAttributeOptions(req: MedusaRequest, options: CheckedOption[]) {
  const result = await checkAttributeOptions(req.scope, options)
  if ('message' in result) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, result.message)
  }
  for (const { id, value } of result.renames) {
    setAtPath(req.body, id, value)
    setAtPath(req.validatedBody, id, value)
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
        { title: option.title, values: [{ id: 'value', value }] },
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
            isText(value) ? [{ id: `add.${i}.values.${j}`, value }] : []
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
                ? [{ id: `update.${i}.add.${j}.value`, value: value.value }]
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

export default defineMiddlewares({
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
      method: ['GET'],
      matcher: '/store/wholesale/variants',
      middlewares: [validateAndTransformQuery(storeVariantsQuerySchema, {})],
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
  ],
})
