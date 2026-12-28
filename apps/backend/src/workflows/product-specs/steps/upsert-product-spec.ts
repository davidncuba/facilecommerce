import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { PRODUCT_SPECS_MODULE } from "../../../modules/product-specs"
import ProductSpecsModuleService from "../../../modules/product-specs/service"
import { specFieldsSchema } from "../../../modules/product-specs/validation"
import { SpecWrite } from "./plan-product-specs"

const COLUMNS = Object.keys(specFieldsSchema.shape)

/** Colunas editáveis de um registro, para restaurá-lo na compensação. */
export const snapshot = (record: object) => ({
  id: (record as { id: string }).id,
  ...Object.fromEntries(
    COLUMNS.map((column) => [
      column,
      (record as Record<string, unknown>)[column] ?? null,
    ])
  ),
})

type Undo = { created?: string; previous?: ReturnType<typeof snapshot> }

/** Grava o padrão do produto e devolve o id quando o registro é novo. */
export const upsertProductSpecStep = createStep(
  "upsert-product-spec",
  async (write: SpecWrite | null, { container }) => {
    const service =
      container.resolve<ProductSpecsModuleService>(PRODUCT_SPECS_MODULE)
    if (!write) {
      return new StepResponse(null, {} as Undo)
    }
    if (write.id) {
      const previous = snapshot(await service.retrieveProductSpec(write.id))
      await service.updateProductSpecs({ ...write.data, id: write.id })
      return new StepResponse(null, { previous } as Undo)
    }
    const created = await service.createProductSpecs(write.data)
    return new StepResponse(created.id, { created: created.id } as Undo)
  },
  async (undo, { container }) => {
    const service =
      container.resolve<ProductSpecsModuleService>(PRODUCT_SPECS_MODULE)
    if (undo?.created) {
      await service.deleteProductSpecs(undo.created)
    }
    if (undo?.previous) {
      await service.updateProductSpecs(undo.previous)
    }
  }
)
