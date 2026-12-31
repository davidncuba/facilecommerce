import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { FREE_SHIPPING_MODULE } from "../../modules/free-shipping"
import type FreeShippingModuleService from "../../modules/free-shipping/service"
import { loadResolvedVariantSpecs } from "../product-specs/load"
import { loadCurrentStoreProfile } from "../store-profile"
import {
  buildFreightContext,
  normalizePostalCode,
  normalizeState,
} from "./freight-context"
import type { ShippingUnit } from "./volumes"

const num = (value: unknown) => (value == null ? null : Number(value))

/**
 * Lê o carrinho gravado e monta o contexto de cotação dele. `has_address` diz
 * se há CEP e UF. Carrinho inexistente devolve `null`.
 */
export async function loadFreightContext(
  container: MedusaContainer,
  cartId: string
) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "cart",
    fields: [
      "id",
      "sales_channel_id",
      "item_total",
      "shipping_address.postal_code",
      "shipping_address.province",
      "items.id",
      "items.variant_id",
      "items.quantity",
      "items.unit_price",
      "items.requires_shipping",
      "items.variant.length",
      "items.variant.width",
      "items.variant.height",
      "items.variant.weight",
    ],
    filters: { id: cartId },
  })
  // Os totais e a variante da linha não aparecem nos tipos gerados.
  const cart = data[0] as any
  if (!cart) {
    return null
  }

  const items: any[] = (cart.items ?? []).filter(
    (item: any) => item.requires_shipping
  )
  const variantIds = items.flatMap((item) => item.variant_id ?? [])
  const specs = variantIds.length
    ? await loadResolvedVariantSpecs(container, variantIds)
    : new Map()
  const units: ShippingUnit[] = items.map((item) => {
    const spec = specs.get(item.variant_id)
    return {
      // Linha sem variante não tem medidas e aparece como faltando.
      variant_id: item.variant_id ?? item.id,
      quantity: Number(item.quantity),
      length_cm: num(item.variant?.length),
      width_cm: num(item.variant?.width),
      thickness_cm: num(item.variant?.height),
      weight_g: num(item.variant?.weight),
      grammage_gsm: spec?.grammage_gsm ?? null,
      unit_price: Number(item.unit_price),
      production_days: spec?.production_days ?? null,
    }
  })

  const profile = loadCurrentStoreProfile()
  const rule = await container
    .resolve<FreeShippingModuleService>(FREE_SHIPPING_MODULE)
    .retrieveRule()
  const address = cart.shipping_address

  return {
    has_address:
      !!normalizePostalCode(address?.postal_code) &&
      !!normalizeState(address?.province),
    context: buildFreightContext({
      cart_id: cartId,
      to_postal_code: address?.postal_code ?? null,
      state: address?.province ?? null,
      units,
      item_total: Number(cart.item_total ?? 0),
      rule,
      from_postal_code: await originPostalCode(
        container,
        cart.sales_channel_id,
        profile.stockLocation.name
      ),
      services: (profile.shipping?.melhorEnvio?.services ?? []).map(
        (service) => service.id
      ),
      now: new Date(),
    }),
  }
}

/** O CEP do local de estoque da loja no canal de vendas do carrinho. */
async function originPostalCode(
  container: MedusaContainer,
  salesChannelId: string,
  locationName: string
): Promise<string> {
  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "sales_channel",
      fields: [
        "stock_locations.name",
        "stock_locations.address.postal_code",
      ],
      filters: { id: salesChannelId },
    })
  const locations: any[] = (data[0] as any)?.stock_locations ?? []
  const location =
    locations.find((l) => l?.name === locationName) ?? locations[0]
  return normalizePostalCode(location?.address?.postal_code) ?? ""
}
