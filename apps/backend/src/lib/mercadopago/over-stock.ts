import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { updateProductVariantsWorkflow } from "@medusajs/medusa/core-flows"
import { PAYMENT_INCIDENTS_MODULE } from "../../modules/payment-incidents"
import type PaymentIncidentsModuleService from "../../modules/payment-incidents/service"
import { describeExternalError } from "../log/safe-error"

/** Item do carrinho pago acima do que o estoque cobre. */
export type OverStockItem = {
  variant_id: string
  sku: string | null
  quantity: number
  available: number
}

type CartRow = {
  sales_channel_id?: string | null
  items?: { variant_id?: string | null; quantity: unknown }[]
}

type VariantRow = {
  id: string
  sku?: string | null
  manage_inventory?: boolean
  allow_backorder?: boolean
}

type InventoryLink = {
  variant_id: string
  required_quantity: unknown
  inventory?: {
    location_levels?: {
      location_id: string
      stocked_quantity: unknown
      reserved_quantity: unknown
    }[]
  } | null
}

/** Uma variante do carrinho e o saldo livre de cada item de estoque dela. */
type VariantStock = {
  variant: VariantRow
  quantity: number
  /** `stocked − reserved` nos locais do canal, por item de estoque. */
  items: { free: number; required: number }[]
}

/** Chave da trava da reconciliação de um carrinho (`reconcile.ts`). */
export const reconcileLockKey = (cartId: string) => `mercadopago:${cartId}`

/**
 * Saldo das variantes do carrinho que controlam estoque: a soma de
 * `stocked − reserved` nos locais do canal de venda do carrinho, por item de
 * estoque. Sem cache: a decisão depende do saldo de agora.
 */
async function readCartStock(
  container: MedusaContainer,
  cartId: string
): Promise<VariantStock[]> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const {
    data: [cart],
  } = await query.graph({
    entity: "cart",
    fields: ["sales_channel_id", "items.variant_id", "items.quantity"],
    filters: { id: cartId },
  })
  const wanted = new Map<string, number>()
  for (const item of (cart as CartRow | undefined)?.items ?? []) {
    if (item.variant_id) {
      wanted.set(
        item.variant_id,
        (wanted.get(item.variant_id) ?? 0) + Number(item.quantity)
      )
    }
  }
  if (!wanted.size || !cart?.sales_channel_id) {
    return []
  }

  const { data: variants } = await query.graph({
    entity: "product_variant",
    fields: ["id", "sku", "manage_inventory", "allow_backorder"],
    filters: { id: [...wanted.keys()] },
  })
  const managed = (variants as VariantRow[]).filter((variant) => variant.manage_inventory)
  if (!managed.length) {
    return []
  }

  const { data: links } = await query.graph({
    entity: "product_variant_inventory_items",
    fields: [
      "variant_id",
      "required_quantity",
      "inventory.location_levels.location_id",
      "inventory.location_levels.stocked_quantity",
      "inventory.location_levels.reserved_quantity",
    ],
    filters: { variant_id: managed.map((variant) => variant.id) },
  })
  const { data: channelLocations } = await query.graph({
    entity: "sales_channel_locations",
    fields: ["stock_location_id"],
    filters: { sales_channel_id: cart.sales_channel_id },
  })
  const locations = new Set(
    (channelLocations as { stock_location_id: string }[]).map(
      (row) => row.stock_location_id
    )
  )

  return managed.flatMap((variant) => {
    const items = (links as InventoryLink[])
      .filter((link) => link.variant_id === variant.id)
      .map((link) => ({
        free: (link.inventory?.location_levels ?? [])
          .filter((level) => locations.has(level.location_id))
          .reduce(
            (sum, level) =>
              sum + Number(level.stocked_quantity) - Number(level.reserved_quantity),
            0
          ),
        required: Number(link.required_quantity || 1),
      }))
    return items.length
      ? [{ variant, quantity: wanted.get(variant.id)!, items }]
      : []
  })
}

const availableOf = (items: VariantStock["items"], reservedHere = 0) =>
  Math.min(
    ...items.map(({ free, required }) =>
      Math.floor((free + reservedHere * required) / required)
    )
  )

const toItem = (stock: VariantStock, available: number): OverStockItem => ({
  variant_id: stock.variant.id,
  sku: stock.variant.sku ?? null,
  quantity: stock.quantity,
  available,
})

/**
 * Variantes do carrinho que o estoque não cobre, antes da conclusão: a
 * disponibilidade é o saldo livre dividido pela quantidade exigida de cada
 * item de estoque. Só entram as que não aceitam encomenda.
 */
export async function findOverStock(
  container: MedusaContainer,
  cartId: string
): Promise<OverStockItem[]> {
  return (await readCartStock(container, cartId)).flatMap((stock) => {
    if (stock.variant.allow_backorder) {
      return []
    }
    const available = availableOf(stock.items)
    return available < stock.quantity ? [toItem(stock, available)] : []
  })
}

/**
 * Depois da conclusão: variantes do carrinho com saldo negativo. Pega o pedido
 * que passou numa janela de encomenda aberta por outro carrinho. O
 * `available` é o de antes da reserva deste pedido.
 */
export async function findNegativeStock(
  container: MedusaContainer,
  cartId: string
): Promise<OverStockItem[]> {
  return (await readCartStock(container, cartId)).flatMap((stock) =>
    stock.items.some(({ free }) => free < 0)
      ? [toItem(stock, availableOf(stock.items, stock.quantity))]
      : []
  )
}

const holds = (container: MedusaContainer) =>
  container.resolve<PaymentIncidentsModuleService>(PAYMENT_INCIDENTS_MODULE)

const setBackorder = (
  container: MedusaContainer,
  variantIds: string[],
  allow: boolean
) =>
  updateProductVariantsWorkflow(container).run({
    input: {
      product_variants: variantIds.map((id) => ({ id, allow_backorder: allow })),
    },
  })

// A mensagem de um erro do MP (ou de um workflow) pode repetir dados do comprador.
const reason = describeExternalError

/**
 * Conclui o carrinho pago mesmo sem estoque ("pagou pagou"): as variantes sem
 * saldo aceitam encomenda só durante a conclusão, e o estoque fica negativo.
 * A vitrine continua parando de vender sem estoque: o `allow_backorder` volta
 * a `false` no `finally`, também quando a conclusão falha. As variantes ficam
 * gravadas (`backorder_hold`) antes de ligar: se o processo cair na janela, o
 * job desliga. Roda na trava do carrinho.
 */
export async function completeDespiteStock<T>(
  container: MedusaContainer,
  cartId: string,
  complete: () => Promise<T>
): Promise<{ result: T; overStock: OverStockItem[] }> {
  const overStock = await findOverStock(container, cartId)
  if (!overStock.length) {
    return { result: await complete(), overStock }
  }
  const variantIds = overStock.map((item) => item.variant_id)
  const recorded = await holds(container).createBackorderHolds(
    variantIds.map((variant_id) => ({ cart_id: cartId, variant_id }))
  )
  await setBackorder(container, variantIds, true)
  try {
    return { result: await complete(), overStock }
  } finally {
    try {
      await setBackorder(container, variantIds, false)
      await holds(container).deleteBackorderHolds(recorded.map((hold) => hold.id))
    } catch (error) {
      // As linhas ficam: o job desliga na próxima rodada.
      container
        .resolve(ContainerRegistrationKeys.LOGGER)
        .error(
          `Mercado Pago: as variantes ${variantIds.join(", ")} continuam aceitando encomenda; o job tenta desligar: ${reason(error)}`
        )
    }
  }
}

/**
 * Desliga o `allow_backorder` que uma reconciliação interrompida deixou
 * ligado. Só mexe nos carrinhos cuja trava está livre (nenhuma reconciliação
 * em curso), e não desliga uma variante que outra janela aberta ainda usa.
 */
export async function releaseLeftoverBackorders(
  container: MedusaContainer
): Promise<string[]> {
  const service = holds(container)
  const rows = await service.listBackorderHolds({})
  if (!rows.length) {
    return []
  }
  const locking = container.resolve(Modules.LOCKING)
  const byCart = new Map<string, typeof rows>()
  for (const row of rows) {
    byCart.set(row.cart_id, [...(byCart.get(row.cart_id) ?? []), row])
  }

  const stale: typeof rows = []
  const busy = new Set<string>()
  for (const [cartId, cartRows] of byCart) {
    // Com a trava na mão por um instante, a janela deste carrinho não está
    // aberta: as linhas são de um processo que caiu.
    const free = await locking
      .execute(reconcileLockKey(cartId), async () => true, { timeout: 1 })
      .catch(() => false)
    if (free) {
      stale.push(...cartRows)
    } else {
      cartRows.forEach((row) => busy.add(row.variant_id))
    }
  }
  const variantIds = [...new Set(stale.map((row) => row.variant_id))].filter(
    (id) => !busy.has(id)
  )
  if (variantIds.length) {
    await setBackorder(container, variantIds, false)
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(
        `Mercado Pago: allow_backorder ficou ligado nas variantes ${variantIds.join(", ")} depois de uma reconciliação interrompida; desligado pelo job`
      )
  }
  const cleared = stale.filter((row) => !busy.has(row.variant_id))
  if (cleared.length) {
    await service.deleteBackorderHolds(cleared.map((row) => row.id))
  }
  return variantIds
}
