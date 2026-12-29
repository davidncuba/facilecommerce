import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { updateProductVariantsWorkflow } from "@medusajs/medusa/core-flows"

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

/**
 * Variantes do carrinho que o estoque não cobre: a disponibilidade é a soma de
 * `stocked − reserved` nos locais do canal de venda do carrinho, dividida pela
 * quantidade exigida de cada item de estoque. Só entram as que controlam
 * estoque e não aceitam encomenda.
 */
export async function findOverStock(
  container: MedusaContainer,
  cartId: string
): Promise<OverStockItem[]> {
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
  const managed = (variants as VariantRow[]).filter(
    (variant) => variant.manage_inventory && !variant.allow_backorder
  )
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
    const perItem = (links as InventoryLink[])
      .filter((link) => link.variant_id === variant.id)
      .map((link) => {
        const free = (link.inventory?.location_levels ?? [])
          .filter((level) => locations.has(level.location_id))
          .reduce(
            (sum, level) =>
              sum + Number(level.stocked_quantity) - Number(level.reserved_quantity),
            0
          )
        return Math.floor(free / Number(link.required_quantity || 1))
      })
    if (!perItem.length) {
      return []
    }
    const available = Math.min(...perItem)
    const quantity = wanted.get(variant.id)!
    return available < quantity
      ? [{ variant_id: variant.id, sku: variant.sku ?? null, quantity, available }]
      : []
  })
}

const setBackorder = (
  container: MedusaContainer,
  items: OverStockItem[],
  allow: boolean
) =>
  updateProductVariantsWorkflow(container).run({
    input: {
      product_variants: items.map((item) => ({
        id: item.variant_id,
        allow_backorder: allow,
      })),
    },
  })

/**
 * Conclui o carrinho pago mesmo sem estoque ("pagou pagou"): as variantes sem
 * saldo aceitam encomenda só durante a conclusão, e o estoque fica negativo.
 * A vitrine continua parando de vender sem estoque: o `allow_backorder` volta
 * a `false` no `finally`, também quando a conclusão falha.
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
  await setBackorder(container, overStock, true)
  try {
    return { result: await complete(), overStock }
  } finally {
    try {
      await setBackorder(container, overStock, false)
    } catch (error) {
      container
        .resolve(ContainerRegistrationKeys.LOGGER)
        .error(
          `Mercado Pago: as variantes ${overStock
            .map((item) => item.variant_id)
            .join(", ")} continuam aceitando encomenda; desligue no admin: ${
            (error as { message?: string })?.message ?? String(error)
          }`
        )
    }
  }
}
