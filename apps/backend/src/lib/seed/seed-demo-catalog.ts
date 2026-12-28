import type { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  ProductStatus,
} from "@medusajs/framework/utils"
import {
  createInventoryLevelsWorkflow,
  createProductsWorkflow,
  linkProductsToSalesChannelWorkflow,
} from "@medusajs/medusa/core-flows"
import type { StoreProfile } from "../store-profile"

type DemoProduct = {
  handle: string
  title: string
  sku: string
  /** Valor decimal na moeda do perfil (Medusa guarda preços como estão, sem centavos). */
  price: number
}

/** Produtos de demonstração, sempre marcados como fictícios no título. */
export const DEMO_PRODUCTS: readonly DemoProduct[] = [
  { handle: "ficticio-caixa-8x8x3", title: "[FICTÍCIO] Caixa 8×8×3 cm", sku: "FICT-0808-03", price: 1.2 },
  { handle: "ficticio-caixa-15x12x4", title: "[FICTÍCIO] Caixa 15×12×4 cm", sku: "FICT-1512-04", price: 2.5 },
  { handle: "ficticio-caixa-19x15x6", title: "[FICTÍCIO] Caixa 19×15×6 cm", sku: "FICT-1915-06", price: 3.9 },
]

const DEMO_STOCK = 1000
const OPTION_TITLE = "Modelo"
const OPTION_VALUE = "Padrão"

/**
 * Cria os produtos fictícios publicados no canal do perfil, com estoque no
 * local do perfil. Idempotente pelo `handle`; reruns recriam estoque e vínculo
 * de canal que faltarem. Requer `seedStore` antes.
 */
export async function seedDemoCatalog(
  container: MedusaContainer,
  profile: StoreProfile
): Promise<{ created: number; skipped: number }> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)

  const {
    data: [salesChannel],
  } = await query.graph({
    entity: "sales_channel",
    fields: ["id"],
    filters: { name: profile.salesChannel.name },
  })
  const {
    data: [stockLocation],
  } = await query.graph({
    entity: "stock_location",
    fields: ["id"],
    filters: { name: profile.stockLocation.name },
  })
  if (!salesChannel || !stockLocation) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Canal "${profile.salesChannel.name}" ou local "${profile.stockLocation.name}" não encontrado. Rode seedStore antes do catálogo.`
    )
  }

  // O perfil padrão de frete vem de uma migration-script do core; pode faltar
  // em bancos sem scripts (ex.: testes de integração).
  const {
    data: [shippingProfile],
  } = await query.graph({ entity: "shipping_profile", fields: ["id"] })

  const handles = DEMO_PRODUCTS.map((p) => p.handle)
  const { data: existing } = await query.graph({
    entity: "product",
    fields: ["handle"],
    filters: { handle: handles },
  })
  const taken = new Set(existing.map((p) => p.handle))
  const missing = DEMO_PRODUCTS.filter((p) => !taken.has(p.handle))
  const skipped = DEMO_PRODUCTS.length - missing.length

  if (missing.length) {
    await createProductsWorkflow(container).run({
      input: {
        products: missing.map((p) => ({
          title: p.title,
          handle: p.handle,
          description: "Produto fictício para demonstração. Não está à venda.",
          status: ProductStatus.PUBLISHED,
          ...(shippingProfile ? { shipping_profile_id: shippingProfile.id } : {}),
          sales_channels: [{ id: salesChannel.id }],
          options: [{ title: OPTION_TITLE, values: [OPTION_VALUE] }],
          variants: [
            {
              title: OPTION_VALUE,
              sku: p.sku,
              manage_inventory: true,
              options: { [OPTION_TITLE]: OPTION_VALUE },
              prices: [{ amount: p.price, currency_code: profile.currency }],
            },
          ],
        })),
      },
    })
  }

  // Reparo: criar produtos e estoque são workflows separados, então uma
  // execução interrompida pode deixar produto sem estoque no local ou sem
  // vínculo com o canal. Toda execução confere e completa o que faltar.
  const { data: products } = await query.graph({
    entity: "product",
    fields: ["id", "sales_channels.id", "variants.inventory_items.inventory_item_id"],
    filters: { handle: handles },
  })

  const unlinked = products
    .filter((p) => {
      const channels: ({ id: string } | null)[] = p.sales_channels ?? []
      return !channels.some((c) => c?.id === salesChannel.id)
    })
    .map((p) => p.id)
  if (unlinked.length) {
    await linkProductsToSalesChannelWorkflow(container).run({
      input: { id: salesChannel.id, add: unlinked },
    })
    logger.info(`Catálogo fictício: ${unlinked.length} produto(s) religado(s) ao canal.`)
  }

  type VariantRow = { inventory_items?: ({ inventory_item_id: string } | null)[] | null } | null
  const inventoryItemIds = products.flatMap((product) => {
    const variants: VariantRow[] = product.variants ?? []
    return variants.flatMap((variant) =>
      (variant?.inventory_items ?? []).flatMap((item) => (item ? [item.inventory_item_id] : []))
    )
  })
  const { data: levels } = inventoryItemIds.length
    ? await query.graph({
        entity: "inventory_level",
        fields: ["inventory_item_id"],
        filters: { inventory_item_id: inventoryItemIds, location_id: stockLocation.id },
      })
    : { data: [] }
  const stocked = new Set(levels.map((level) => level.inventory_item_id))
  const unstocked = inventoryItemIds.filter((id) => !stocked.has(id))
  if (unstocked.length) {
    await createInventoryLevelsWorkflow(container).run({
      input: {
        inventory_levels: unstocked.map((inventory_item_id) => ({
          inventory_item_id,
          location_id: stockLocation.id,
          stocked_quantity: DEMO_STOCK,
        })),
      },
    })
    if (!missing.length) {
      logger.info(`Catálogo fictício: estoque recriado para ${unstocked.length} item(ns).`)
    }
  }

  logger.info(`Catálogo fictício: ${missing.length} criado(s), ${skipped} já existente(s).`)
  return { created: missing.length, skipped }
}
