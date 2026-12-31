import type { MedusaContainer } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import {
  addToCartWorkflow,
  completeCartWorkflow,
  createCartWorkflow,
  updateLineItemInCartWorkflow,
} from "@medusajs/medusa/core-flows"
import { buyerError, phoneError } from "../../lib/checkout/buyer"
import { loadResolvedVariantSpecs } from "../../lib/product-specs/load"
import { validateQuantity } from "../../lib/product-specs/validate-quantity"
import {
  copyFreightRecordsToOrder,
  syncFreightRecords,
} from "../freight/sync-freight-record"

// Cada hook de workflow aceita um único handler: validações futuras destes
// workflows entram neste arquivo.

type Item = { variant_id?: string | null; quantity?: unknown }

const listCartLines = (
  container: MedusaContainer,
  cartId: string,
  filters: { variant_id?: string[] } = {}
) =>
  container.resolve(Modules.CART).listLineItems(
    { cart_id: cartId, ...filters },
    // Sem `take` o módulo devolve só a primeira página.
    { select: ["id", "variant_id", "quantity"], take: null }
  )

/**
 * Valida o total de cada variante de `items`, somando todas as linhas dela:
 * o core junta linhas iguais, mas metadata diferente cria outra linha.
 */
async function assertCartQuantities(container: MedusaContainer, items: Item[]) {
  const totals = new Map<string, number>()
  for (const item of items) {
    if (item.variant_id) {
      totals.set(
        item.variant_id,
        (totals.get(item.variant_id) ?? 0) + Number(item.quantity ?? 1)
      )
    }
  }
  if (!totals.size) {
    return
  }

  const specs = await loadResolvedVariantSpecs(container, [...totals.keys()])
  for (const [variantId, total] of totals) {
    const spec = specs.get(variantId)
    // Variante inexistente: o próprio core recusa.
    if (!spec) {
      continue
    }
    const result = validateQuantity(total, spec)
    if ("message" in result) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, result.message)
    }
  }
}

addToCartWorkflow.hooks.validate(async ({ input }, { container }) => {
  const added: Item[] = input.items ?? []
  const variantIds = added.flatMap((item) => item.variant_id ?? [])
  if (!variantIds.length) {
    return
  }
  const existing = await listCartLines(container, input.cart_id, {
    variant_id: variantIds,
  })
  await assertCartQuantities(container, [...existing, ...added])
})

updateLineItemInCartWorkflow.hooks.validate(
  async ({ input }, { container }) => {
    const quantity = Number(input.update.quantity ?? 0)
    // Zero remove a linha, o que é sempre permitido.
    if (!quantity) {
      return
    }
    const lines = await listCartLines(container, input.cart_id)
    const line = lines.find((l) => l.id === input.item_id)
    if (!line?.variant_id) {
      return
    }
    await assertCartQuantities(container, [
      ...lines.filter(
        (l) => l.id !== line.id && l.variant_id === line.variant_id
      ),
      { variant_id: line.variant_id, quantity },
    ])
  }
)

// `POST /store/carts` também aceita itens e não passa pelos hooks acima.
createCartWorkflow.hooks.validate(async ({ cart }, { container }) => {
  await assertCartQuantities(container, cart.items ?? [])
})

// Na conclusão: linhas podem ter sido removidas, ou a especificação mudou
// depois que o carrinho foi montado. O comprador e o telefone de entrega também
// são conferidos aqui; o core copia `cart.metadata` para o pedido. Por último, o
// frete: pode precisar cotar de novo.
completeCartWorkflow.hooks.validate(async ({ cart }, { container }) => {
  // Repetir a conclusão devolve o pedido já criado.
  if (cart.completed_at) {
    return
  }
  await assertCartQuantities(container, cart.items ?? [])
  const message =
    buyerError(cart.metadata?.buyer) ??
    phoneError(cart.shipping_address?.phone)
  if (message) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, message)
  }
  await syncFreightRecords(container, cart.id)
})

// O hook existe no core, mas fica fora dos tipos: só `validate` está na resposta
// do workflow.
const { beforePaymentAuthorization } =
  completeCartWorkflow.hooks as unknown as {
    beforePaymentAuthorization: (
      invoke: (
        data: { input: { id: string } },
        context: { container: MedusaContainer }
      ) => Promise<void>
    ) => void
  }

beforePaymentAuthorization(async ({ input }, { container }) => {
  await copyFreightRecordsToOrder(container, input.id)
})
