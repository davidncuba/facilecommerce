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
  return withOrderMetadataLock(container, orderId, async () => {
    const orders = container.resolve(Modules.ORDER)
    const order = await orders.retrieveOrder(orderId, { select: ["id", "metadata"] })
    const next = change({ ...(order.metadata ?? {}) })
    if (!next) {
      return false
    }
    await orders.updateOrders(orderId, { metadata: next })
    return true
  })
}

/** Uma entrada de `order.metadata.email_changes`. */
export type EmailChange = { from: string | null; to: string; at: string }

/**
 * Troca o `order.email` e guarda o anterior em `metadata.email_changes`, numa
 * gravação só e na trava do metadata. Devolve se trocou.
 */
export async function updateOrderEmail(
  container: MedusaContainer,
  orderId: string,
  email: string
): Promise<boolean> {
  return withOrderMetadataLock(container, orderId, async () => {
    const orders = container.resolve(Modules.ORDER)
    const order = await orders.retrieveOrder(orderId, {
      select: ["id", "email", "metadata"],
    })
    // A caixa e as pontas não fazem um endereço diferente.
    const normalize = (value: string) => value.trim().toLowerCase()
    if (order.email && normalize(order.email) === normalize(email)) {
      return false
    }
    const metadata: Metadata = { ...(order.metadata ?? {}) }
    const change: EmailChange = {
      from: order.email ?? null,
      to: email,
      at: new Date().toISOString(),
    }
    metadata.email_changes = [
      ...((metadata.email_changes as EmailChange[]) ?? []),
      change,
    ]
    await orders.updateOrders(orderId, { email, metadata })
    return true
  })
}

function withOrderMetadataLock<T>(
  container: MedusaContainer,
  orderId: string,
  job: () => Promise<T>
): Promise<T> {
  return container
    .resolve(Modules.LOCKING)
    .execute(orderMetadataLockKey(orderId), job, { timeout: LOCK_TIMEOUT })
}
