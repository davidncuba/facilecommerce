import type { IProductModuleService } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { syncOptionAttributesWorkflow } from "./sync-option-attributes"

export type SwapAttributeOptionValueInput = {
  value_id: string
  /** Rótulo da lista de Atributos, já conferido por quem chama. */
  value: string
}

/**
 * Pelo módulo, sem os hooks: a alteração da opção confere todos os valores
 * dela, e uma opção compartilhada com outro valor antigo seria recusada.
 */
const renameAttributeOptionValueStep = createStep(
  "rename-attribute-option-value",
  async ({ value_id, value }: SwapAttributeOptionValueInput, { container }) => {
    const products = container.resolve<IProductModuleService>(Modules.PRODUCT)
    const previous = await products.retrieveProductOptionValue(value_id)
    await products.updateProductOptionValues(value_id, { value })
    return new StepResponse(void 0, { id: value_id, value: previous.value })
  },
  async (previous, { container }) => {
    if (previous) {
      await container
        .resolve<IProductModuleService>(Modules.PRODUCT)
        .updateProductOptionValues(previous.id, { value: previous.value })
    }
  }
)

/** Copia o novo Atributo para a ficha de todos os produtos que ligam o valor. */
const syncProductsWithOptionValueStep = createStep(
  "sync-products-with-option-value",
  async ({ value_id }: SwapAttributeOptionValueInput, { container }) => {
    const { data } = await container
      .resolve(ContainerRegistrationKeys.QUERY)
      .graph({
        entity: "product_option_value",
        fields: ["product_options.product_id"],
        filters: { id: value_id },
      })
    // Os campos do pivô não aparecem nos tipos gerados do query.graph.
    const productIds = new Set<string>(
      (data as any[]).flatMap((value) =>
        (value.product_options ?? []).flatMap(
          (link: any) => link?.product_id ?? []
        )
      )
    )
    // Cada cópia trava a ficha do produto; rodar como passo pularia a trava.
    for (const product_id of productIds) {
      await syncOptionAttributesWorkflow(container).run({
        input: { product_id },
      })
    }
    return new StepResponse([...productIds])
  }
)

/** Troca um valor de opção Cor/Visor e atualiza a ficha das variantes. */
export const swapAttributeOptionValueWorkflow = createWorkflow(
  "swap-attribute-option-value",
  function (input: SwapAttributeOptionValueInput) {
    renameAttributeOptionValueStep(input)
    return new WorkflowResponse(syncProductsWithOptionValueStep(input))
  }
)
