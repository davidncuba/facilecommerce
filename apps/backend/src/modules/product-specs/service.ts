import { MedusaError, MedusaService } from "@medusajs/framework/utils"
import AttributeValue from "./models/attribute-value"
import ProductSpec from "./models/product-spec"
import VariantSpec from "./models/variant-spec"
import { slugifyAttribute } from "./validation"

type Write = (data: unknown, context?: unknown) => Promise<unknown>

/** O slug é sempre derivado do rótulo; um slug avulso é recusado. */
const withSlug = <T extends object>(data: T): T => {
  if ("label" in data && typeof data.label === "string") {
    return { ...data, slug: slugifyAttribute(data.label) }
  }
  if ("slug" in data && data.slug !== undefined) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "O slug é derivado do rótulo e não pode ser gravado sozinho."
    )
  }
  return data
}

const withSlugs = (input: any): any => {
  if (Array.isArray(input)) {
    return input.map(withSlugs)
  }
  if ("selector" in input) {
    return { ...input, data: withSlugs(input.data) }
  }
  return withSlug(input)
}

class ProductSpecsModuleService extends MedusaService({
  AttributeValue,
  ProductSpec,
  VariantSpec,
}) {
  constructor() {
    super(...arguments)

    // Envolve os métodos gerados em vez de redeclará-los, para manter as
    // sobrecargas de tipo (um registro, lista ou selector).
    const create = this.createAttributeValues.bind(this) as Write
    const update = this.updateAttributeValues.bind(this) as Write
    // `Object.assign` porque os métodos gerados são tipados como somente leitura.
    Object.assign(this, {
      createAttributeValues: async (data: unknown, context?: unknown) =>
        create(withSlugs(data), context),
      updateAttributeValues: async (data: unknown, context?: unknown) =>
        update(withSlugs(data), context),
    })
  }
}

export default ProductSpecsModuleService
