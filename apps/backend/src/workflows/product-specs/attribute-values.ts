import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { MedusaError } from "@medusajs/framework/utils"
import { PRODUCT_SPECS_MODULE } from "../../modules/product-specs"
import ProductSpecsModuleService from "../../modules/product-specs/service"
import {
  AttributeValueInput,
  AttributeValueUpdate,
} from "../../modules/product-specs/validation"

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

export const updateAttributeValueWorkflow = createWorkflow(
  "update-attribute-value",
  function (input: UpdateInput) {
    return new WorkflowResponse(updateAttributeValueStep(input))
  }
)

const deleteAttributeValueStep = createStep(
  "delete-attribute-value",
  async (id: string, { container }) => {
    const service =
      container.resolve<ProductSpecsModuleService>(PRODUCT_SPECS_MODULE)
    await service.retrieveAttributeValue(id)

    const inUse = {
      $or: [{ material_id: id }, { color_id: id }, { window_type_id: id }],
    }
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
