import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import type {
  IProductModuleService,
  MedusaContainer,
} from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { emitEventStep } from "@medusajs/medusa/core-flows"
import {
  loadAttributeUsage,
  ProductRef,
} from "../../lib/product-specs/load"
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
type Usage = Awaited<ReturnType<typeof loadAttributeUsage>>

/**
 * Recusa do Atributo em uso, com os produtos na mensagem e em `products`
 * (propriedade própria do erro, que o workflow preserva ao serializá-lo).
 */
export function attributeInUseError(
  action: "desativado" | "excluído",
  products: ProductRef[]
) {
  const titles = products.map((product) => product.title).join(", ")
  const message = titles
    ? `O valor está em uso e não pode ser ${action}. Troque nestes produtos antes: ${titles}.`
    : `O valor está em uso numa ficha e não pode ser ${action}.`
  return Object.assign(
    new MedusaError(MedusaError.Types.CONFLICT, message),
    { products }
  )
}

/**
 * Uso do Atributo antes da alteração. Passar para `review` um Atributo em uso
 * é recusado: as opções e fichas que o usam ficariam fora da lista.
 */
const checkAttributeUpdateStep = createStep(
  "check-attribute-update",
  async (input: UpdateInput, { container }) => {
    const service =
      container.resolve<ProductSpecsModuleService>(PRODUCT_SPECS_MODULE)
    const current = await service.retrieveAttributeValue(input.id)
    const usage = await loadAttributeUsage(container, current)
    if (
      input.status === "review" &&
      current.status === "active" &&
      usage.inUse
    ) {
      throw attributeInUseError("desativado", usage.products)
    }
    return new StepResponse(usage)
  }
)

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

type OptionValueRename = { id: string; value: string }

const renameOptionValues = async (
  container: MedusaContainer,
  renames: OptionValueRename[]
) => {
  const products = container.resolve<IProductModuleService>(Modules.PRODUCT)
  for (const { id, value } of renames) {
    await products.updateProductOptionValues(id, { value })
  }
}

/**
 * Os valores de opção com o rótulo antigo passam ao novo. Pelo módulo, sem os
 * hooks: o valor antigo pode estar numa opção com outro valor fora da lista,
 * que a alteração da opção recusaria.
 */
const renameAttributeOptionValuesStep = createStep(
  "rename-attribute-option-values",
  async (
    { label, optionValues }: { label?: string; optionValues: Usage["optionValues"] },
    { container }
  ) => {
    const renames = label
      ? optionValues.filter((value) => value.value !== label)
      : []
    await renameOptionValues(
      container,
      renames.map(({ id }) => ({ id, value: label! }))
    )
    return new StepResponse(
      void 0,
      renames.map(({ id, value }) => ({ id, value }))
    )
  },
  async (previous, { container }) => {
    if (previous?.length) {
      await renameOptionValues(container, previous)
    }
  }
)

export const updateAttributeValueWorkflow = createWorkflow(
  "update-attribute-value",
  function (input: UpdateInput) {
    const usage = checkAttributeUpdateStep(input)
    const value = updateAttributeValueStep(input)
    const renameInput = transform({ input, usage }, ({ input, usage }) => ({
      label: input.label,
      optionValues: usage.optionValues,
    }))
    renameAttributeOptionValuesStep(renameInput)

    // Rótulo e status entram no índice de busca: reindexa quem usa o Atributo.
    const eventData = transform({ usage }, ({ usage }) =>
      [
        ...new Set([
          ...usage.specProductIds,
          ...usage.optionValues.flatMap((value) =>
            value.products.map((product) => product.id)
          ),
        ]),
      ].map((id) => ({ id }))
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
    const current = await service.retrieveAttributeValue(id)

    const { products, inUse } = await loadAttributeUsage(container, current)
    if (inUse) {
      throw attributeInUseError("excluído", products)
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
