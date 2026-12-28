import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { PRODUCT_SPECS_MODULE } from "../../../modules/product-specs"
import ProductSpecsModuleService from "../../../modules/product-specs/service"
import { VariantSpecWrite } from "./plan-product-specs"
import { snapshot } from "./upsert-product-spec"

type Undo = { created: string[]; previous: ReturnType<typeof snapshot>[] }

/** Grava as variantes e devolve os pares novos, que ainda precisam de link. */
export const upsertVariantSpecsStep = createStep(
  "upsert-variant-specs",
  async (writes: VariantSpecWrite[], { container }) => {
    const service =
      container.resolve<ProductSpecsModuleService>(PRODUCT_SPECS_MODULE)
    const updates = writes.filter((write) => write.id)
    const creates = writes.filter((write) => !write.id)

    const previous = updates.length
      ? (
          await service.listVariantSpecs(
            { id: updates.map((write) => write.id!) },
            { take: null }
          )
        ).map(snapshot)
      : []
    const created = creates.length
      ? await service.createVariantSpecs(creates.map((write) => write.data))
      : []
    const undo: Undo = { created: created.map((spec) => spec.id), previous }
    if (updates.length) {
      await service.updateVariantSpecs(
        updates.map((write) => ({ ...write.data, id: write.id! }))
      )
    }

    return new StepResponse(
      creates.map((write, index) => ({
        variant_id: write.variant_id,
        variant_spec_id: created[index].id,
      })),
      undo
    )
  },
  async (undo, { container }) => {
    const service =
      container.resolve<ProductSpecsModuleService>(PRODUCT_SPECS_MODULE)
    if (undo?.created.length) {
      await service.deleteVariantSpecs(undo.created)
    }
    if (undo?.previous.length) {
      await service.updateVariantSpecs(undo.previous)
    }
  }
)
