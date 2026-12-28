import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  createApiKeysWorkflow,
  createRegionsWorkflow,
  createSalesChannelsWorkflow,
  createStockLocationsWorkflow,
  createStoresWorkflow,
  createTaxRegionsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
  linkSalesChannelsToStockLocationWorkflow,
  updateStoresWorkflow,
} from "@medusajs/medusa/core-flows"
import { DEFAULT_REGION_STORE_POLICIES } from "../region-store-policies"
import type { StoreProfile } from "../store-profile"

export type SeedStoreResult = {
  regionId: string
  salesChannelId: string
  publishableKey: string
  stockLocationId: string
}

const MANUAL_FULFILLMENT_PROVIDER = "manual_manual"
const SYSTEM_PAYMENT_PROVIDER = "pp_system_default"
const SYSTEM_TAX_PROVIDER = "tp_system"

const ids = (items: ({ id: string } | null | undefined)[] | null | undefined) =>
  (items ?? []).flatMap((item) => (item ? [item.id] : []))

/**
 * Configura loja, canal de venda, chave publicável, região, regiões fiscais e
 * local de estoque a partir do perfil. Idempotente: cada entidade é procurada
 * pelo nome (ou país, nas regiões fiscais) antes de ser criada, e os vínculos
 * só são criados quando faltam. Não cria opções de frete (Fase 3).
 */
export async function seedStore(
  container: MedusaContainer,
  profile: StoreProfile
): Promise<SeedStoreResult> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const link = container.resolve(ContainerRegistrationKeys.LINK)

  // ---- Canal de venda --------------------------------------------------------
  const {
    data: [existingChannel],
  } = await query.graph({
    entity: "sales_channel",
    fields: ["id"],
    filters: { name: profile.salesChannel.name },
  })
  let salesChannelId: string
  if (existingChannel) {
    salesChannelId = existingChannel.id
  } else {
    const {
      result: [channel],
    } = await createSalesChannelsWorkflow(container).run({
      input: { salesChannelsData: [{ name: profile.salesChannel.name }] },
    })
    salesChannelId = channel.id
    logger.info(`Canal de venda criado: ${profile.salesChannel.name}`)
  }

  // ---- Chave publicável ------------------------------------------------------
  const {
    data: [existingKey],
  } = await query.graph({
    entity: "api_key",
    fields: ["id", "token", "sales_channels.id"],
    filters: { title: profile.publishableKeyTitle, type: "publishable" },
  })
  let apiKeyId: string
  let publishableKey: string
  let keyChannelIds: string[]
  if (existingKey) {
    apiKeyId = existingKey.id
    publishableKey = existingKey.token
    keyChannelIds = ids(existingKey.sales_channels)
  } else {
    const {
      result: [apiKey],
    } = await createApiKeysWorkflow(container).run({
      input: {
        api_keys: [
          { title: profile.publishableKeyTitle, type: "publishable", created_by: "" },
        ],
      },
    })
    apiKeyId = apiKey.id
    publishableKey = apiKey.token
    keyChannelIds = []
    logger.info(`Chave publicável criada: ${profile.publishableKeyTitle}`)
  }
  if (!keyChannelIds.includes(salesChannelId)) {
    await linkSalesChannelsToApiKeyWorkflow(container).run({
      input: { id: apiKeyId, add: [salesChannelId] },
    })
  }

  // ---- Região ----------------------------------------------------------------
  const {
    data: [existingRegion],
  } = await query.graph({
    entity: "region",
    fields: ["id"],
    filters: { name: profile.region.name },
  })
  let regionId: string
  if (existingRegion) {
    regionId = existingRegion.id
  } else {
    const {
      result: [region],
    } = await createRegionsWorkflow(container).run({
      input: {
        regions: [
          {
            name: profile.region.name,
            currency_code: profile.currency,
            countries: profile.region.countries,
            automatic_taxes: profile.region.automaticTaxes,
            payment_providers: [SYSTEM_PAYMENT_PROVIDER],
            metadata: DEFAULT_REGION_STORE_POLICIES,
          },
        ],
      },
    })
    regionId = region.id
    logger.info(`Região criada: ${profile.region.name} (${profile.currency})`)
  }

  // ---- Loja ------------------------------------------------------------------
  // O boot do Medusa (createDefaultsWorkflow) já cria uma loja padrão; ela é
  // atualizada com os dados do perfil em vez de ganhar uma segunda loja.
  const storeData = {
    name: profile.storeName,
    supported_currencies: [{ currency_code: profile.currency, is_default: true }],
    default_sales_channel_id: salesChannelId,
    default_region_id: regionId,
  }
  const {
    data: [existingStore],
  } = await query.graph({ entity: "store", fields: ["id"] })
  if (existingStore) {
    await updateStoresWorkflow(container).run({
      input: { selector: { id: existingStore.id }, update: storeData },
    })
  } else {
    await createStoresWorkflow(container).run({ input: { stores: [storeData] } })
  }

  // ---- Regiões fiscais -------------------------------------------------------
  const { data: taxRegions } = await query.graph({
    entity: "tax_region",
    fields: ["country_code"],
    filters: { country_code: profile.region.countries },
  })
  const missingTaxCountries = profile.region.countries.filter(
    (country) => !taxRegions.some((tax) => tax.country_code === country)
  )
  if (missingTaxCountries.length) {
    await createTaxRegionsWorkflow(container).run({
      input: missingTaxCountries.map((country_code) => ({
        country_code,
        provider_id: SYSTEM_TAX_PROVIDER,
      })),
    })
  }

  // ---- Local de estoque ------------------------------------------------------
  const {
    data: [existingLocation],
  } = await query.graph({
    entity: "stock_location",
    fields: ["id", "sales_channels.id", "fulfillment_providers.id"],
    filters: { name: profile.stockLocation.name },
  })
  let stockLocationId: string
  let locationChannelIds: string[]
  let locationProviderIds: string[]
  if (existingLocation) {
    stockLocationId = existingLocation.id
    locationChannelIds = ids(existingLocation.sales_channels)
    locationProviderIds = ids(existingLocation.fulfillment_providers)
  } else {
    const {
      result: [location],
    } = await createStockLocationsWorkflow(container).run({
      input: {
        locations: [
          {
            name: profile.stockLocation.name,
            address: {
              city: profile.stockLocation.address.city,
              country_code: profile.stockLocation.address.countryCode.toUpperCase(),
              address_1: "",
            },
          },
        ],
      },
    })
    stockLocationId = location.id
    locationChannelIds = []
    locationProviderIds = []
    logger.info(`Local de estoque criado: ${profile.stockLocation.name}`)
  }
  if (!locationProviderIds.includes(MANUAL_FULFILLMENT_PROVIDER)) {
    await link.create({
      [Modules.STOCK_LOCATION]: { stock_location_id: stockLocationId },
      [Modules.FULFILLMENT]: { fulfillment_provider_id: MANUAL_FULFILLMENT_PROVIDER },
    })
  }
  if (!locationChannelIds.includes(salesChannelId)) {
    await linkSalesChannelsToStockLocationWorkflow(container).run({
      input: { id: stockLocationId, add: [salesChannelId] },
    })
  }

  logger.info(`Loja "${profile.storeName}" pronta. Chave publicável: ${publishableKey}`)

  return { regionId, salesChannelId, publishableKey, stockLocationId }
}
