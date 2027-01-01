import { setTimeout as sleep } from "timers/promises"
import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { recalculateWholesalePricesWorkflow } from "../workflows/wholesale/recalculate-wholesale-prices"
import { describeExternalError } from "../lib/log/safe-error"

/**
 * Tentativas do recálculo. A retentativa fica aqui porque nenhum event bus
 * repete sozinho: o local não tem retentativa, e o Redis só repete com
 * `attempts` definido por quem emite, o que os workflows do core não fazem.
 * Uma falha não pode deixar a variante sem faixas: o core já as apagou quando
 * o preço base mudou.
 */
export const RECALCULATE_ATTEMPTS = 3
const RETRY_DELAY_MS = 500

/**
 * O admin muda o preço base pelos workflows de variante
 * (`updateProductVariantsWorkflow`, `upsertVariantPricesWorkflow`), que emitem
 * `product-variant.updated`, e cria variantes com preço por
 * `createProductVariantsWorkflow`, que emite `product-variant.created`. O
 * recálculo grava pelo módulo de pricing, que não emite esses eventos, e por
 * isso não dispara a si mesmo.
 */
export default async function recalculateWholesaleOnPriceChange({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  for (let attempt = 1; attempt <= RECALCULATE_ATTEMPTS; attempt++) {
    try {
      await recalculateWholesalePricesWorkflow(container).run({
        input: { variant_ids: [data.id] },
      })
      return
    } catch (error) {
      const reason = describeExternalError(error)
      if (attempt === RECALCULATE_ATTEMPTS) {
        logger.error(
          `Falha ao recalcular as faixas de atacado da variante ${data.id} depois de ${attempt} tentativas: ${reason}`
        )
        return
      }
      logger.warn(
        `Recálculo das faixas de atacado da variante ${data.id} falhou (tentativa ${attempt}): ${reason}. Tentando de novo.`
      )
      await sleep(RETRY_DELAY_MS * attempt)
    }
  }
}

export const config: SubscriberConfig = {
  event: ["product-variant.updated", "product-variant.created"],
}
