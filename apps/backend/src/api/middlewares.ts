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
