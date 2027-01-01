import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { syncOptionAttributesWorkflow } from "../workflows/product-specs/sync-option-attributes"
import { describeExternalError } from "../lib/log/safe-error"

/** Produtos atingidos pelo evento, cujo payload é `{ id }` da entidade. */
async function productIdsFor(
  container: MedusaContainer,
  name: string,
  id: string
): Promise<string[]> {
  if (name.startsWith("product.")) {
    return [id]
  }
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  if (name.startsWith("product-variant.")) {
    const { data } = await query.graph({
      entity: "product_variant",
      fields: ["product_id"],
      filters: { id },
    })
    return data.flatMap((variant) => variant.product_id ?? [])
  }
  const { data } = await query.graph({
    entity: "product_option_value",
    fields: ["variants.product_id"],
    filters: { id },
  })
  const variants = data.flatMap(
    (value) => (value.variants ?? []) as ({ product_id?: string | null } | null)[]
  )
  return [...new Set(variants.flatMap((variant) => variant?.product_id ?? []))]
}

/**
 * A opção Cor/Visor manda na ficha técnica: ao gravar o produto, as variantes
 * ou um valor de opção, a ficha das variantes recebe o mesmo Atributo.
 */
export default async function syncOptionAttributes({
  event: { name, data },
  container,
}: SubscriberArgs<{ id: string }>) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  try {
    for (const product_id of await productIdsFor(container, name, data.id)) {
      await syncOptionAttributesWorkflow(container).run({ input: { product_id } })
    }
  } catch (error) {
    // Erros de workflow chegam como objeto com `message`.
    const reason = describeExternalError(error)
    logger.error(
      `Falha ao copiar cor e visor das opções para a ficha (${name} ${data.id}): ${reason}`
    )
  }
}

export const config: SubscriberConfig = {
  event: [
    "product.created",
    "product.updated",
    "product-variant.created",
    "product-variant.updated",
    "product-option-value.updated",
  ],
}
