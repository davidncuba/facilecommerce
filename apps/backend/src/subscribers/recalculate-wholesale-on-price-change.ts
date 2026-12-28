import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { recalculateWholesalePricesWorkflow } from "../workflows/wholesale/recalculate-wholesale-prices"

/**
 * O admin muda o preço base pelos workflows de variante
 * (`updateProductVariantsWorkflow`, `upsertVariantPricesWorkflow`), que emitem
 * `product-variant.updated`. O recálculo grava pelo módulo de pricing, que não
 * emite esse evento, e por isso não dispara a si mesmo.
 */
export default async function recalculateWholesaleOnPriceChange({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  try {
    await recalculateWholesalePricesWorkflow(container).run({
      input: { variant_ids: [data.id] },
    })
  } catch (error) {
    logger.error(
      `Falha ao recalcular as faixas de atacado da variante ${data.id}: ${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }
}

export const config: SubscriberConfig = {
  event: "product-variant.updated",
}
