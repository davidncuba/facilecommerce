import { setTimeout as sleep } from "timers/promises"
import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { RECALCULATE_WHOLESALE_PRICES_WORKFLOW } from "../../workflows/wholesale/workflow-ids"
import { describeExternalError } from "../log/safe-error"

export const BOOT_RECALCULATE_ATTEMPTS = 3
const RETRY_DELAY_MS = 1000

/**
 * Recálculo completo dos preços de faixa na subida do app. O perfil da loja
 * (`features.wholesale` incluído) só muda com deploy ou reinício, e nada mais
 * reage a essa troca: sem isto, desligar o atacado deixaria os preços de faixa
 * gravados (e cobrados pelo carrinho), e religá-lo não os recriaria. O
 * workflow compara antes de gravar, então uma subida sem mudança não grava
 * nada, e trava as variantes, então servidor e worker podem rodar juntos.
 *
 * Roda `recalculateWholesalePricesWorkflow` pelo id, no Workflow Engine: este
 * arquivo é importado pelo serviço do módulo `wholesale`, e importar o
 * workflow daqui fecharia um ciclo (o workflow importa o módulo).
 *
 * Nunca lança: uma falha é repetida e, no fim, só registrada no log.
 */
export async function recalculateWholesalePricesOnBoot(
  container: MedusaContainer
): Promise<void> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  for (let attempt = 1; attempt <= BOOT_RECALCULATE_ATTEMPTS; attempt++) {
    try {
      const { result } = await container
        .resolve(Modules.WORKFLOW_ENGINE)
        .run(RECALCULATE_WHOLESALE_PRICES_WORKFLOW, { input: {} })
      logger.info(
        `Faixas de atacado recalculadas na subida: ${result?.updated ?? 0} variante(s) atualizada(s).`
      )
      return
    } catch (error) {
      const reason = describeExternalError(error)
      if (attempt === BOOT_RECALCULATE_ATTEMPTS) {
        logger.error(
          `Falha ao recalcular as faixas de atacado na subida depois de ${attempt} tentativas: ${reason}`
        )
        return
      }
      logger.warn(
        `Recálculo das faixas de atacado na subida falhou (tentativa ${attempt}): ${reason}. Tentando de novo.`
      )
      await sleep(RETRY_DELAY_MS * attempt)
    }
  }
}
