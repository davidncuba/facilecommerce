import { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"
import { PRODUCT_SPECS_MODULE } from "../../modules/product-specs"
import ProductSpecsModuleService from "../../modules/product-specs/service"
import { loadCurrentStoreProfile } from "../store-profile"
import {
  attributeKindForOption,
  checkOptionValues,
  findAttribute,
  OPTION_ATTRIBUTE_KINDS,
  OptionAttributeKind,
} from "./attribute-options"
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

/** Atributos ativos das listas que as opções de produto seguem, por tipo. */
export async function loadActiveOptionAttributes(
  container: MedusaContainer
): Promise<Record<OptionAttributeKind, { id: string; label: string }[]>> {
  const values = await container
    .resolve<ProductSpecsModuleService>(PRODUCT_SPECS_MODULE)
    .listAttributeValues(
      { kind: [...OPTION_ATTRIBUTE_KINDS], status: "active" },
      { select: ["id", "kind", "label"], take: null }
    )
  const result = { color: [], window_type: [] } as Record<
    OptionAttributeKind,
    { id: string; label: string }[]
  >
  for (const { id, kind, label } of values) {
    result[kind as OptionAttributeKind].push({ id, label })
  }
  return result
}

/**
 * Atributo que cada variante recebe das opções de Atributo do produto, por
 * tipo: o id, ou `null` quando o valor gravado não está na lista ativa. Tipos
 * sem opção no produto ficam de fora.
 */
export async function loadVariantOptionAttributes(
  container: MedusaContainer,
  productId: string
): Promise<Map<string, Partial<Record<OptionAttributeKind, string | null>>>> {
  const result = new Map<
    string,
    Partial<Record<OptionAttributeKind, string | null>>
  >()
  const map = loadCurrentStoreProfile().attributeOptions
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "product",
    fields: [
      "options.id",
      "options.title",
      "variants.id",
      "variants.options.value",
      "variants.options.option_id",
    ],
    filters: { id: productId },
  })
  const product = data[0]
  const kinds = new Map<string, OptionAttributeKind>()
  for (const option of product?.options ?? []) {
    const kind = attributeKindForOption(option.title, map)
    if (kind) {
      kinds.set(option.id, kind)
    }
  }
  if (!kinds.size) {
    return result
  }
  const active = await loadActiveOptionAttributes(container)
  for (const variant of product.variants ?? []) {
    const attributes: Partial<Record<OptionAttributeKind, string | null>> = {}
    for (const value of variant.options ?? []) {
      const kind = value.option_id ? kinds.get(value.option_id) : undefined
      if (kind) {
        attributes[kind] = findAttribute(value.value, active[kind])?.id ?? null
      }
    }
    result.set(variant.id, attributes)
  }
  return result
}

/**
 * `checkOptionValues` com o perfil em execução e os Atributos ativos, lidos só
 * quando alguma opção é de Atributo.
 */
export async function checkAttributeOptions(
  container: MedusaContainer,
  options: { title: string; values: { id: string; value: string }[] }[]
) {
  const map = loadCurrentStoreProfile().attributeOptions
  if (!options.some((option) => attributeKindForOption(option.title, map))) {
    return { renames: [] }
  }
  return checkOptionValues(options, map, await loadActiveOptionAttributes(container))
}

export type OptionWithValues = {
  id: string
  title: string
  values: { id: string; value: string }[]
}

/** Opções de produto com todos os valores delas. */
export async function loadOptionsWithValues(
  container: MedusaContainer,
  ids: string[]
): Promise<OptionWithValues[]> {
  if (!ids.length) {
    return []
  }
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "product_option",
    fields: ["id", "title", "values.id", "values.value"],
    filters: { id: ids },
  })
  return data as OptionWithValues[]
}
