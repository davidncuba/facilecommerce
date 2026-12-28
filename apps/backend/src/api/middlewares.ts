import {
  configureStoreSearch,
  defineMiddlewares,
  validateAndTransformBody,
  validateAndTransformQuery,
} from '@medusajs/framework/http'
import { createFindParams } from '@medusajs/medusa/api/utils/validators'
import {
  attributeValueInputSchema,
  attributeValueQuerySchema,
  attributeValueUpdateSchema,
  productSpecsInputSchema,
} from '../modules/product-specs/validation'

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
  ],
})
