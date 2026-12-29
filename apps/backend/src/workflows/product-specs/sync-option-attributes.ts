import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  when,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { acquireLockStep, releaseLockStep } from "@medusajs/medusa/core-flows"
import { OPTION_ATTRIBUTE_KINDS } from "../../lib/product-specs/attribute-options"
import { loadVariantOptionAttributes } from "../../lib/product-specs/load"
import type { SpecInput } from "../../modules/product-specs/validation"
import {
  productSpecsLockKey,
  upsertProductSpecsWorkflow,
} from "./upsert-product-specs"

export type SyncOptionAttributesInput = { product_id: string }

/**
 * Fichas de variante cuja cor ou visor difere do Atributo da opção. Valores
 * fora da lista não mudam a ficha: o responsável corrige a opção antes.
 */
const planOptionAttributesStep = createStep(
  "plan-option-attributes",
  async ({ product_id }: SyncOptionAttributesInput, { container }) => {
    const fromOptions = await loadVariantOptionAttributes(container, product_id)
    if (!fromOptions.size) {
      return new StepResponse([])
    }
    const { data } = await container
      .resolve(ContainerRegistrationKeys.QUERY)
      .graph({
        entity: "product_variant",
        fields: ["id", "variant_spec.color_id", "variant_spec.window_type_id"],
        filters: { id: [...fromOptions.keys()] },
      })
    // Os campos dos links não aparecem nos tipos gerados do query.graph.
    const current = new Map(
      (data as any[]).map((variant) => [variant.id, variant.variant_spec ?? {}])
    )
    const writes: { variant_id: string; spec: SpecInput }[] = []
    for (const [variant_id, attributes] of fromOptions) {
      const spec: SpecInput = {}
      for (const kind of OPTION_ATTRIBUTE_KINDS) {
        const id = attributes[kind]
        if (id && current.get(variant_id)?.[`${kind}_id`] !== id) {
          spec[`${kind}_id`] = id
        }
      }
      if (Object.keys(spec).length) {
        writes.push({ variant_id, spec })
      }
    }
    return new StepResponse(writes)
  }
)

/** Copia a cor e o visor das opções de Atributo para a ficha das variantes. */
export const syncOptionAttributesWorkflow = createWorkflow(
  "sync-option-attributes",
  function (input: SyncOptionAttributesInput) {
    // A gravação aninhada não trava (ver `productSpecsLockKey`), e o plano
    // precisa ler a ficha já gravada por outra cópia que rodou antes.
    const lockKey = transform({ input }, ({ input }) =>
      productSpecsLockKey(input.product_id)
    )
    acquireLockStep({ key: lockKey, timeout: 30, ttl: 60 })

    const variants = planOptionAttributesStep(input)
    when({ variants }, ({ variants }) => variants.length > 0).then(() => {
      const upsertInput = transform({ input, variants }, ({ input, variants }) => ({
        product_id: input.product_id,
        variants,
      }))
      upsertProductSpecsWorkflow.runAsStep({ input: upsertInput })
    })

    releaseLockStep({ key: lockKey })
    return new WorkflowResponse(void 0)
  }
)
