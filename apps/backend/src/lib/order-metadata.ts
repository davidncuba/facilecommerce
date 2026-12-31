import type { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

export type Metadata = Record<string, unknown>

/** Segundos de espera pela trava do metadata do pedido. */
const LOCK_TIMEOUT = 60

/** A trava de quem escreve no `order.metadata` (marcas de pagamento, e-mails). */
export const orderMetadataLockKey = (orderId: string) => `order-metadata:${orderId}`

/**
 * O Order Module troca o `metadata` inteiro, sem mesclar: quem escreve nele lê e
 * grava dentro da mesma trava, para uma escrita não apagar a outra. `change`
 * recebe uma cópia e devolve o `metadata` novo, ou `null` para não gravar.
 * Devolve se gravou.
 */
export async function updateOrderMetadata(
  container: MedusaContainer,
  orderId: string,
  change: (metadata: Metadata) => Metadata | null
): Promise<boolean> {
  return container.resolve(Modules.LOCKING).execute(
    orderMetadataLockKey(orderId),
    async () => {
      const orders = container.resolve(Modules.ORDER)
      const order = await orders.retrieveOrder(orderId, { select: ["id", "metadata"] })
      const next = change({ ...(order.metadata ?? {}) })
      if (!next) {
        return false
      }
      await orders.updateOrders(orderId, { metadata: next })
      return true
    },
    { timeout: LOCK_TIMEOUT }
  )
}
