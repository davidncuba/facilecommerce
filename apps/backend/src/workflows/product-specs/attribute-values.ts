import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"
import { emitEventStep } from "@medusajs/medusa/core-flows"
import { PRODUCT_SPECS_MODULE } from "../../modules/product-specs"
import ProductSpecsModuleService from "../../modules/product-specs/service"
import {
  AttributeValueInput,
  AttributeValueUpdate,
} from "../../modules/product-specs/validation"
import { PRODUCT_SPEC_UPDATED } from "./upsert-product-specs"

const createAttributeValueStep = createStep(
  "create-attribute-value",
  async (input: AttributeValueInput, { container }) => {
    const service =
      container.resolve<ProductSpecsModuleService>(PRODUCT_SPECS_MODULE)
    const value = await service.createAttributeValues(input)
    return new StepResponse(value, value.id)
  },
  async (id, { container }) => {
    if (id) {
      await container
        .resolve<ProductSpecsModuleService>(PRODUCT_SPECS_MODULE)
        .deleteAttributeValues(id)
    }
  }
)

export const createAttributeValueWorkflow = createWorkflow(
  "create-attribute-value",
  function (input: AttributeValueInput) {
    return new WorkflowResponse(createAttributeValueStep(input))
  }
)

type UpdateInput = AttributeValueUpdate & { id: string }

const updateAttributeValueStep = createStep(
  "update-attribute-value",
  async (input: UpdateInput, { container }) => {
    const service =
      container.resolve<ProductSpecsModuleService>(PRODUCT_SPECS_MODULE)
    const { id, label, status } = await service.retrieveAttributeValue(input.id)
    const value = await service.updateAttributeValues(input)
    return new StepResponse(value, { id, label, status })
  },
  async (previous, { container }) => {
    if (previous) {
      await container
        .resolve<ProductSpecsModuleService>(PRODUCT_SPECS_MODULE)
        .updateAttributeValues(previous)
    }
  }
)

const usesAttribute = (id: string) => ({
  $or: [{ material_id: id }, { color_id: id }, { window_type_id: id }],
})

/** Produtos com o Atributo na ficha do produto ou de uma variante. */
const listProductsUsingAttributeStep = createStep(
  "list-products-using-attribute",
  async (id: string, { container }) => {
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
    return new StepResponse([...new Set(ids)])
  }
)

export const updateAttributeValueWorkflow = createWorkflow(
  "update-attribute-value",
  function (input: UpdateInput) {
    const value = updateAttributeValueStep(input)

    // Rótulo e status entram no índice de busca: reindexa quem usa o Atributo.
    const productIds = listProductsUsingAttributeStep(input.id)
    const eventData = transform({ productIds }, ({ productIds }) =>
      productIds.map((id) => ({ id }))
    )
    emitEventStep({ eventName: PRODUCT_SPEC_UPDATED, data: eventData })

    return new WorkflowResponse(value)
  }
)

const deleteAttributeValueStep = createStep(
  "delete-attribute-value",
  async (id: string, { container }) => {
    const service =
      container.resolve<ProductSpecsModuleService>(PRODUCT_SPECS_MODULE)
    await service.retrieveAttributeValue(id)

    const inUse = usesAttribute(id)
    const [productSpecs, variantSpecs] = await Promise.all([
      service.listProductSpecs(inUse, { take: 1 }),
      service.listVariantSpecs(inUse, { take: 1 }),
    ])
    if (productSpecs.length || variantSpecs.length) {
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        "O valor está em uso em um produto ou variante e não pode ser excluído."
      )
    }

    await service.softDeleteAttributeValues(id)
    return new StepResponse(id, id)
  },
  async (id, { container }) => {
    if (id) {
      await container
        .resolve<ProductSpecsModuleService>(PRODUCT_SPECS_MODULE)
        .restoreAttributeValues(id)
    }
  }
)

export const deleteAttributeValueWorkflow = createWorkflow(
  "delete-attribute-value",
  function (id: string) {
    return new WorkflowResponse(deleteAttributeValueStep(id))
  }
)
