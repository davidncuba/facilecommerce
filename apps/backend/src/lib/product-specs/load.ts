import { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"
import { PRODUCT_SPECS_MODULE } from "../../modules/product-specs"
import ProductSpecsModuleService from "../../modules/product-specs/service"
import { unitWeightGrams } from "../shipping/volumes"
import { loadCurrentStoreProfile } from "../store-profile"
import {
  attributeKindForOption,
  checkOptionValues,
  findAttribute,
  normalizeLabel,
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
      const resolved = resolveVariantSpec(productSpec, spec)
      // As medidas nativas da variante: folha aberta, espessura e peso.
      const shipping = {
        length: (variant.length ?? null) as number | null,
        width: (variant.width ?? null) as number | null,
        height: (variant.height ?? null) as number | null,
        weight: (variant.weight ?? null) as number | null,
      }
      return {
        variant_id: variant.id as string,
        title: variant.title as string,
        spec,
        resolved,
        shipping,
        computed_weight_g: unitWeightGrams({
          weight_g: shipping.weight,
          length_cm: shipping.length,
          width_cm: shipping.width,
          grammage_gsm: resolved.grammage_gsm,
        }),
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

export type ProductRef = { id: string; title: string }

/**
 * Valores de opção de Atributo do tipo `kind` iguais a `label` (comparados
 * por `normalizeLabel`), com os produtos que ligam cada um.
 */
export async function loadOptionValuesForLabel(
  container: MedusaContainer,
  kind: string,
  label: string
): Promise<{ id: string; value: string; products: ProductRef[] }[]> {
  const map = loadCurrentStoreProfile().attributeOptions
  if (!(OPTION_ATTRIBUTE_KINDS as readonly string[]).includes(kind) || !map?.[kind as OptionAttributeKind]) {
    return []
  }
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data: options } = await query.graph({
    entity: "product_option",
    fields: ["id", "title"],
  })
  const optionIds = options
    .filter((option) => attributeKindForOption(option.title, map) === kind)
    .map((option) => option.id)
  if (!optionIds.length) {
    return []
  }
  const { data: values } = await query.graph({
    entity: "product_option_value",
    fields: [
      "id",
      "value",
      "product_options.product.id",
      "product_options.product.title",
    ],
    filters: { option_id: optionIds },
  })
  const normalized = normalizeLabel(label)
  // Os campos do pivô não aparecem nos tipos gerados do query.graph.
  return (values as any[])
    .filter((value) => normalizeLabel(value.value) === normalized)
    .map((value) => ({
      id: value.id as string,
      value: value.value as string,
      products: uniqueProducts(
        (value.product_options ?? []).map((link: any) => link?.product)
      ),
    }))
}

const uniqueProducts = (products: (ProductRef | null | undefined)[]) => [
  ...new Map(
    products
      .filter((product): product is ProductRef => !!product?.id)
      .map(({ id, title }) => [id, { id, title }])
  ).values(),
]

const usesAttribute = (id: string) => ({
  $or: [{ material_id: id }, { color_id: id }, { window_type_id: id }],
})

/** Produtos com o Atributo na ficha do produto ou de uma variante. */
export async function loadProductIdsWithAttributeInSpecs(
  container: MedusaContainer,
  id: string
): Promise<string[]> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const [productSpecs, variantSpecs] = await Promise.all([
    query.graph({
      entity: "product_spec",
      fields: ["product.id"],
      filters: usesAttribute(id),
    }),
    query.graph({
      entity: "variant_spec",
      fields: ["product_variant.product_id"],
      filters: usesAttribute(id),
    }),
  ])
  // Os campos dos links não aparecem nos tipos gerados do query.graph.
  const ids = [
    ...(productSpecs.data as any[]).map((spec) => spec.product?.id),
    ...(variantSpecs.data as any[]).map(
      (spec) => spec.product_variant?.product_id
    ),
  ].filter((productId): productId is string => Boolean(productId))
  return [...new Set(ids)]
}

/**
 * Se alguma ficha de produto ou de variante usa o Atributo, contado no módulo:
 * uma ficha cujo produto não se resolve pelo link continua contando.
 */
async function isAttributeInSpecs(container: MedusaContainer, id: string) {
  const service =
    container.resolve<ProductSpecsModuleService>(PRODUCT_SPECS_MODULE)
  const [productSpecs, variantSpecs] = await Promise.all([
    service.listProductSpecs(usesAttribute(id), { select: ["id"], take: 1 }),
    service.listVariantSpecs(usesAttribute(id), { select: ["id"], take: 1 }),
  ])
  return productSpecs.length > 0 || variantSpecs.length > 0
}

/**
 * Onde o Atributo é usado: produtos com ele na ficha e valores de opção com o
 * rótulo dele. `products` junta os dois, com título, para a mensagem de uso;
 * `inUse` decide a recusa e também vale para ficha sem produto resolvido.
 */
export async function loadAttributeUsage(
  container: MedusaContainer,
  attribute: { id: string; kind: string; label: string }
) {
  const [specProductIds, optionValues, inSpecs] = await Promise.all([
    loadProductIdsWithAttributeInSpecs(container, attribute.id),
    loadOptionValuesForLabel(container, attribute.kind, attribute.label),
    isAttributeInSpecs(container, attribute.id),
  ])
  const fromOptions = optionValues.flatMap((value) => value.products)
  const known = new Set(fromOptions.map((product) => product.id))
  const missing = specProductIds.filter((id) => !known.has(id))
  let fromSpecs: ProductRef[] = []
  if (missing.length) {
    const { data } = await container
      .resolve(ContainerRegistrationKeys.QUERY)
      .graph({ entity: "product", fields: ["id", "title"], filters: { id: missing } })
    fromSpecs = data.map(({ id, title }) => ({ id, title }))
  }
  const products = uniqueProducts([...fromOptions, ...fromSpecs]).sort(
    (a, b) => a.title.localeCompare(b.title, "pt-BR")
  )
  return {
    specProductIds,
    optionValues,
    products,
    inUse: inSpecs || products.length > 0,
  }
}

export type ProductAttributeOptions = {
  options: {
    option_id: string
    title: string
    kind: OptionAttributeKind
    /** `other_products`: os outros produtos que ligam o valor e mudam junto. */
    values: {
      id: string
      value: string
      valid: boolean
      other_products: ProductRef[]
    }[]
  }[]
  choices: Record<OptionAttributeKind, { id: string; label: string }[]>
  locked_variants: Record<string, OptionAttributeKind[]>
}

/**
 * Os produtos, fora `productId`, que ligam cada valor: o valor de opção é
 * compartilhado, e trocá-lo muda todos eles.
 */
async function loadOtherProductsByValue(
  container: MedusaContainer,
  productId: string,
  valueIds: string[]
): Promise<Map<string, ProductRef[]>> {
  if (!valueIds.length) {
    return new Map()
  }
  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "product_option_value",
      fields: ["id", "product_options.product.id", "product_options.product.title"],
      filters: { id: valueIds },
    })
  // Os campos do pivô não aparecem nos tipos gerados do query.graph.
  return new Map(
    (data as any[]).map((value) => [
      value.id as string,
      uniqueProducts(
        (value.product_options ?? []).map((link: any) => link?.product)
      )
        .filter((product) => product.id !== productId)
        .sort((a, b) => a.title.localeCompare(b.title, "pt-BR")),
    ])
  )
}

/** Formato de `GET /admin/products/:id/attribute-options`. */
export async function loadProductAttributeOptions(
  container: MedusaContainer,
  productId: string
): Promise<ProductAttributeOptions> {
  const map = loadCurrentStoreProfile().attributeOptions
  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "product",
      fields: [
        "id",
        "options.id",
        "options.title",
        "options.values.id",
        "options.values.value",
        "variants.id",
      ],
      filters: { id: productId },
    })
  const product = data[0] as
    | {
        options?: OptionWithValues[] | null
        variants?: { id: string }[] | null
      }
    | undefined
  if (!product) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Produto ${productId} não encontrado.`
    )
  }
  const [choices, fromOptions] = await Promise.all([
    loadActiveOptionAttributes(container),
    loadVariantOptionAttributes(container, productId),
  ])
  const attributeOptions = (product.options ?? []).flatMap((option) => {
    const kind = attributeKindForOption(option.title, map)
    return kind ? [{ option, kind }] : []
  })
  const otherProducts = await loadOtherProductsByValue(
    container,
    productId,
    attributeOptions.flatMap(({ option }) =>
      (option.values ?? []).map((value) => value.id)
    )
  )
  const options: ProductAttributeOptions["options"] = attributeOptions.map(
    ({ option, kind }) => {
      const values = [...(option.values ?? [])]
        .map(({ id, value }) => ({
          id,
          value,
          valid: !!findAttribute(value, choices[kind]),
          other_products: otherProducts.get(id) ?? [],
        }))
        .sort((a, b) => a.value.localeCompare(b.value, "pt-BR"))
      return { option_id: option.id, title: option.title, kind, values }
    }
  )
  // Campos da ficha que vêm da opção: os de valor na lista ativa, como na
  // recusa da gravação da ficha.
  const locked_variants: Record<string, OptionAttributeKind[]> = {}
  for (const variant of product.variants ?? []) {
    const attributes = fromOptions.get(variant.id) ?? {}
    locked_variants[variant.id] = OPTION_ATTRIBUTE_KINDS.filter(
      (kind) => !!attributes[kind]
    )
  }
  return { options, choices, locked_variants }
}
