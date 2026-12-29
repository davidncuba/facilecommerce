import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

/** Caracteres do documento que a confirmação do pedido mostra. */
const VISIBLE = 3

/**
 * A Store API serve o carrinho concluído a quem tem o id dele (que sai do
 * pedido), com o metadata. Concluído o pedido, o carrinho fica só com a dica
 * do comprador (tipo e fim do documento); o comprador inteiro continua no
 * metadata do pedido, que só a Admin API serve.
 *
 * Pelo módulo e não por workflow: o `updateCartWorkflow` recusa carrinho
 * concluído. A validação da conclusão ignora carrinho já concluído, então a
 * dica não volta a ser validada como comprador.
 */
export default async function scrubCartBuyer({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  try {
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const {
      data: [order],
    } = await query.graph({
      entity: "order",
      fields: ["id", "cart.id", "cart.metadata"],
      filters: { id: data.id },
    })
    const cart = order?.cart
    const metadata = (cart?.metadata ?? {}) as Record<string, unknown>
    const buyer = metadata.buyer as
      | { type?: unknown; document?: unknown }
      | undefined
    if (!cart?.id || typeof buyer?.document !== "string") {
      return
    }

    // O merge do metadata é raso: `buyer` é trocado inteiro.
    await container.resolve(Modules.CART).updateCarts(cart.id, {
      metadata: {
        ...metadata,
        buyer: { type: buyer.type, document_end: buyer.document.slice(-VISIBLE) },
      },
    })
  } catch (error) {
    const reason = (error as { message?: string })?.message ?? String(error)
    logger.error(
      `Falha ao limpar o comprador do carrinho do pedido ${data.id}: ${reason}`
    )
  }
}

export const config: SubscriberConfig = {
  event: "order.placed",
}
