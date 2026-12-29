import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { Modules } from "@medusajs/framework/utils"
import {
  acquireLockStep,
  createRemoteLinkStep,
  emitEventStep,
  releaseLockStep,
} from "@medusajs/medusa/core-flows"
import { PRODUCT_SPECS_MODULE } from "../../modules/product-specs"
import {
  planProductSpecsStep,
  UpsertProductSpecsInput,
} from "./steps/plan-product-specs"
import { upsertProductSpecStep } from "./steps/upsert-product-spec"
import { upsertVariantSpecsStep } from "./steps/upsert-variant-specs"

/** Payload `{ id }` com o produto (ou lista de produtos) cuja ficha mudou. */
export const PRODUCT_SPEC_UPDATED = "product-spec.updated"

/**
 * Trava das gravações da ficha de um produto. Rodando como passo de outro
 * workflow, este não trava: quem o chama trava com esta mesma chave.
 */
export const productSpecsLockKey = (productId: string) =>
  `product-specs:${productId}`

/**
 * Alteração parcial: campo ausente é mantido e null volta a herdar. Variantes
 * não enviadas não mudam.
 */
export const upsertProductSpecsWorkflow = createWorkflow(
  "upsert-product-specs",
  function (input: UpsertProductSpecsInput) {
    const lockKey = transform(
      { input },
      ({ input }) => productSpecsLockKey(input.product_id)
    )
    // Duas gravações simultâneas criariam dois registros para o mesmo produto.
    acquireLockStep({ key: lockKey, timeout: 5, ttl: 30 })

    const plan = planProductSpecsStep(input)
    const productSpecId = upsertProductSpecStep(plan.productWrite)
    const newVariantSpecs = upsertVariantSpecsStep(plan.variantWrites)

    const links = transform(
      { input, productSpecId, newVariantSpecs },
      ({ input, productSpecId, newVariantSpecs }) => [
        ...(productSpecId
          ? [
              {
                [Modules.PRODUCT]: { product_id: input.product_id },
                [PRODUCT_SPECS_MODULE]: { product_spec_id: productSpecId },
              },
            ]
          : []),
        ...newVariantSpecs.map((spec) => ({
          [Modules.PRODUCT]: { product_variant_id: spec.variant_id },
          [PRODUCT_SPECS_MODULE]: { variant_spec_id: spec.variant_spec_id },
        })),
      ]
    )
    createRemoteLinkStep(links)

    releaseLockStep({ key: lockKey })

    // O índice de busca reindexa o produto.
    const eventData = transform({ input }, ({ input }) => ({
      id: input.product_id,
    }))
    emitEventStep({ eventName: PRODUCT_SPEC_UPDATED, data: eventData })

    return new WorkflowResponse(void 0)
  }
)
