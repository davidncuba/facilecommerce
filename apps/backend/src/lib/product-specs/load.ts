import { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"
import { resolveVariantSpec, toSpecFields } from "./resolve"

/** Campos de `query.graph` de uma ficha e dos Atributos dela. */
export const specFields = (prefix: string) => [
  `${prefix}.*`,
  `${prefix}.material.*`,
  `${prefix}.color.*`,
  `${prefix}.window_type.*`,
]

/** Produto com canais, variantes e os registros de especificação ligados. */
export async function loadProductWithSpecs(
  container: MedusaContainer,
  productId: string
) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "product",
    fields: [
      "id",
      "status",
      "sales_channels.id",
      "variants.id",
      "variants.title",
      "variants.variant_rank",
      "variants.weight",
      "variants.length",
      "variants.width",
      "variants.height",
      ...specFields("product_spec"),
      ...specFields("variants.variant_spec"),
    ],
    filters: { id: productId },
  })
  // Os campos dos links não aparecem nos tipos gerados do query.graph.
  const product = data[0] as any
  if (!product) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Produto ${productId} não encontrado.`
    )
  }
  const variants = [...(product.variants ?? [])].sort(
    (a, b) => (a.variant_rank ?? 0) - (b.variant_rank ?? 0)
  )
  return { ...product, variants }
}

/** Formato de `GET /admin/products/:id/specs`. */
export async function loadAdminProductSpecs(
  container: MedusaContainer,
  productId: string
) {
  const product = await loadProductWithSpecs(container, productId)
  const productSpec = toSpecFields(product.product_spec)
  return {
    product: productSpec,
    variants: product.variants.map((variant: any) => {
      const spec = toSpecFields(variant.variant_spec)
      return {
        variant_id: variant.id as string,
        title: variant.title as string,
        spec,
        resolved: resolveVariantSpec(productSpec, spec),
      }
    }),
  }
}

/** Especificação resolvida de cada variante, por id. */
export async function loadResolvedVariantSpecs(
  container: MedusaContainer,
  variantIds: string[]
) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "product_variant",
    fields: ["id", "variant_spec.*", "product.product_spec.*"],
    filters: { id: variantIds },
  })
  // Os campos dos links não aparecem nos tipos gerados do query.graph.
  return new Map(
    (data as any[]).map((variant) => [
      variant.id as string,
      resolveVariantSpec(
        toSpecFields(variant.product?.product_spec),
        toSpecFields(variant.variant_spec)
      ),
    ])
  )
}
