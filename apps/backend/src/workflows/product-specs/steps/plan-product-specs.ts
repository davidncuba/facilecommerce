import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { MedusaError } from "@medusajs/framework/utils"
import {
  OPTION_ATTRIBUTE_KINDS,
  optionLockedError,
} from "../../../lib/product-specs/attribute-options"
import {
  loadProductWithSpecs,
  loadVariantOptionAttributes,
} from "../../../lib/product-specs/load"
import { loadCurrentStoreProfile } from "../../../lib/store-profile"
import { PRODUCT_SPECS_MODULE } from "../../../modules/product-specs"
import ProductSpecsModuleService from "../../../modules/product-specs/service"
import {
  ATTRIBUTE_KINDS,
  productSpecsInputSchema,
  ProductSpecsInput,
  SpecInput,
} from "../../../modules/product-specs/validation"

export type UpsertProductSpecsInput = ProductSpecsInput & { product_id: string }

/** Gravação de uma especificação; sem `id`, o registro ainda não existe. */
export type SpecWrite = { id: string | null; data: SpecInput }
export type VariantSpecWrite = SpecWrite & { variant_id: string }

const invalid = (message: string) =>
  new MedusaError(MedusaError.Types.INVALID_DATA, message)

type Quantities = {
  min_quantity?: number | null
  step_quantity?: number | null
}

/** Confere a regra do múltiplo sobre os valores já herdados. */
const assertMultiple = (
  product: Quantities,
  variant: Quantities,
  where: string
) => {
  const min = variant.min_quantity ?? product.min_quantity ?? 1
  const step = variant.step_quantity ?? product.step_quantity ?? 1
  if (min % step !== 0) {
    throw invalid(
      `A quantidade mínima (${min}) precisa ser múltiplo do passo (${step}) ${where}.`
    )
  }
}

/** Valida a entrada inteira antes de qualquer gravação. */
export const planProductSpecsStep = createStep(
  "plan-product-specs",
  async (input: UpsertProductSpecsInput, { container }) => {
    const { product_id, ...body } = input
    const { product: productInput, variants: variantInputs = [] } =
      productSpecsInputSchema.parse(body)
    const product = await loadProductWithSpecs(container, product_id)

    const variantsById = new Map<string, any>(
      product.variants.map((variant: any) => [variant.id, variant])
    )
    const inputsById = new Map<string, SpecInput>()
    for (const { variant_id, spec } of variantInputs) {
      if (!variantsById.has(variant_id)) {
        throw invalid(`A variante ${variant_id} não é deste produto.`)
      }
      if (inputsById.has(variant_id)) {
        throw invalid(`A variante ${variant_id} foi enviada mais de uma vez.`)
      }
      inputsById.set(variant_id, spec)
    }

    // Cor e visor de uma variante com opção de Atributo vêm da opção.
    const sendsOptionKind = [...inputsById.values()].some((spec) =>
      OPTION_ATTRIBUTE_KINDS.some((kind) => spec[`${kind}_id`] !== undefined)
    )
    if (sendsOptionKind) {
      const fromOptions = await loadVariantOptionAttributes(container, product_id)
      const titles = loadCurrentStoreProfile().attributeOptions ?? {}
      for (const [variantId, spec] of inputsById) {
        const locked = fromOptions.get(variantId) ?? {}
        for (const kind of OPTION_ATTRIBUTE_KINDS) {
          const sent = spec[`${kind}_id`]
          const attributeId = locked[kind]
          if (attributeId && sent !== undefined && sent !== attributeId) {
            throw invalid(optionLockedError(kind, titles[kind]!))
          }
        }
      }
    }

    const specs = [productInput ?? {}, ...inputsById.values()]
    const ids = specs.flatMap((spec) =>
      ATTRIBUTE_KINDS.flatMap((kind) => spec[`${kind}_id`] ?? [])
    )
    if (ids.length) {
      const service =
        container.resolve<ProductSpecsModuleService>(PRODUCT_SPECS_MODULE)
      const values = await service.listAttributeValues(
        { id: ids },
        { take: null }
      )
      const kinds = new Map(values.map((value) => [value.id, value.kind]))
      for (const spec of specs) {
        for (const kind of ATTRIBUTE_KINDS) {
          const id = spec[`${kind}_id`]
          if (id && kinds.get(id) !== kind) {
            throw invalid(`O valor ${id} não existe em "${kind}".`)
          }
        }
      }
    }

    // A regra vale para o que ficará gravado, inclusive em variantes não
    // enviadas que herdam do produto.
    const nextProduct = { ...product.product_spec, ...productInput }
    assertMultiple(nextProduct, {}, "no padrão do produto")
    for (const variant of product.variants) {
      assertMultiple(
        nextProduct,
        { ...variant.variant_spec, ...inputsById.get(variant.id) },
        `na variante "${variant.title}"`
      )
    }

    const hasFields = (spec?: SpecInput) =>
      !!spec && Object.values(spec).some((value) => value !== undefined)

    const productWrite: SpecWrite | null = hasFields(productInput)
      ? { id: product.product_spec?.id ?? null, data: productInput! }
      : null
    const variantWrites: VariantSpecWrite[] = [...inputsById]
      .filter(([, spec]) => hasFields(spec))
      .map(([variant_id, data]) => ({
        variant_id,
        id: variantsById.get(variant_id).variant_spec?.id ?? null,
        data,
      }))

    return new StepResponse({ productWrite, variantWrites })
  }
)
