import type {
  FulfillmentWorkflow,
  MedusaContainer,
} from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  createApiKeysWorkflow,
  createRegionsWorkflow,
  createSalesChannelsWorkflow,
  createShippingOptionsWorkflow,
  createShippingProfilesWorkflow,
  createStockLocationsWorkflow,
  createStoresWorkflow,
  createTaxRegionsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
  linkSalesChannelsToStockLocationWorkflow,
  updateRegionsWorkflow,
  updateStoresWorkflow,
} from "@medusajs/medusa/core-flows"
import { validateEnv } from "../config/env"
import { DEFAULT_REGION_STORE_POLICIES } from "../region-store-policies"
import type { StoreProfile } from "../store-profile"
import {
  regionPaymentProviders,
  SYSTEM_PAYMENT_PROVIDER,
} from "./region-payment-providers"

export type SeedStoreResult = {
  regionId: string
  salesChannelId: string
  publishableKey: string
  stockLocationId: string
}

const MANUAL_FULFILLMENT_PROVIDER = "manual_manual"
const SYSTEM_TAX_PROVIDER = "tp_system"

const ids = (items: ({ id: string } | null | undefined)[] | null | undefined) =>
  (items ?? []).flatMap((item) => (item ? [item.id] : []))

/**
 * Configura loja, canal de venda, chave publicável, região, regiões fiscais e
 * local de estoque a partir do perfil. Idempotente: cada entidade é procurada
 * pelo nome (ou país, nas regiões fiscais) antes de ser criada, e os vínculos
 * só são criados quando faltam. A única opção de frete criada é a de teste,
 * e só quando o perfil declara `testShipping`.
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
  const env = validateEnv(process.env)
  const paymentOptions = {
    mercadopago: !!env.mercadopago,
    production: env.nodeEnv === "production",
  }
  const {
    data: [existingRegion],
  } = await query.graph({
    entity: "region",
    fields: ["id", "payment_providers.id"],
    filters: { name: profile.region.name },
  })
  let regionId: string
  if (existingRegion) {
    regionId = existingRegion.id
    const current = ids(existingRegion.payment_providers)
    const wanted = regionPaymentProviders(current, paymentOptions)
    // A lista enviada substitui a da região: só há o que fazer se ela mudou.
    if ([...current].sort().join() !== [...wanted].sort().join()) {
      await updateRegionsWorkflow(container).run({
        input: {
          selector: { id: regionId },
          update: { payment_providers: wanted },
        },
      })
      logger.info(`Pagamentos da região: ${wanted.join(", ")}`)
    }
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
            payment_providers: regionPaymentProviders(
              [SYSTEM_PAYMENT_PROVIDER],
              paymentOptions
            ),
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
  const { data: stores } = await query.graph({
    entity: "store",
    fields: ["id", "name", "metadata"],
  })
  // Por fim, a loja ainda sem dono: a padrão do boot do Medusa.
  const existingStore =
    stores.find((s) => s.metadata?.profile_slug === profile.slug) ??
    stores.find((s) => s.name === profile.storeName) ??
    stores.find((s) => !s.metadata?.profile_slug)
  const metadata = { ...existingStore?.metadata, profile_slug: profile.slug }
  if (existingStore) {
    await updateStoresWorkflow(container).run({
      input: {
        selector: { id: existingStore.id },
        update: { ...storeData, metadata },
      },
    })
  } else {
    await createStoresWorkflow(container).run({
      input: { stores: [{ ...storeData, metadata }] },
    })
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

  await seedTestShipping(container, profile, stockLocationId)

  logger.info(`Loja "${profile.storeName}" pronta. Chave publicável: ${publishableKey}`)

  return { regionId, salesChannelId, publishableKey, stockLocationId }
}

/**
 * Entrega manual de preço fixo para os países da região: perfil de envio
 * padrão, conjunto de atendimento ligado ao local de estoque e a opção. Cada
 * um é procurado antes de ser criado (a opção, pelo nome). O prazo vai em
 * `metadata.delivery_days`, que a listagem da Store API só devolve quando pedido
 * com `fields=+metadata` (na URL, `fields=%2Bmetadata`).
 */
async function seedTestShipping(
  container: MedusaContainer,
  profile: StoreProfile,
  stockLocationId: string
): Promise<void> {
  const { testShipping } = profile
  if (!testShipping) {
    return
  }

  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const link = container.resolve(ContainerRegistrationKeys.LINK)
  const fulfillment = container.resolve(Modules.FULFILLMENT)

  // Em bancos migrados, o perfil padrão já vem de uma migration-script do core.
  const {
    data: [existingShippingProfile],
  } = await query.graph({
    entity: "shipping_profile",
    fields: ["id"],
    filters: { type: "default" },
  })
  let shippingProfileId: string
  if (existingShippingProfile) {
    shippingProfileId = existingShippingProfile.id
  } else {
    const {
      result: [shippingProfile],
    } = await createShippingProfilesWorkflow(container).run({
      input: { data: [{ name: "Default Shipping Profile", type: "default" }] },
    })
    shippingProfileId = shippingProfile.id
  }

  const setName = `${profile.stockLocation.name} - envio`
  const [existingSet] = await fulfillment.listFulfillmentSets(
    { name: setName },
    { relations: ["service_zones"] }
  )
  const set =
    existingSet ??
    (await fulfillment.createFulfillmentSets({
      name: setName,
      type: "shipping",
      service_zones: [
        {
          name: `${profile.region.name} - envio`,
          geo_zones: profile.region.countries.map((country_code) => ({
            type: "country" as const,
            country_code,
          })),
        },
      ],
    }))

  const {
    data: [location],
  } = await query.graph({
    entity: "stock_location",
    fields: ["fulfillment_sets.id"],
    filters: { id: stockLocationId },
  })
  if (!ids(location.fulfillment_sets).includes(set.id)) {
    await link.create({
      [Modules.STOCK_LOCATION]: { stock_location_id: stockLocationId },
      [Modules.FULFILLMENT]: { fulfillment_set_id: set.id },
    })
  }

  const {
    data: [existingOption],
  } = await query.graph({
    entity: "shipping_option",
    fields: ["id"],
    filters: { name: testShipping.name },
  })
  if (existingOption) {
    return
  }
  // O workflow repassa `metadata` ao módulo, mas o tipo de entrada do 2.25 não
  // o declara.
  const option: FulfillmentWorkflow.CreateShippingOptionsWorkflowInput & {
    metadata: Record<string, unknown>
  } = {
    name: testShipping.name,
    price_type: "flat",
    provider_id: MANUAL_FULFILLMENT_PROVIDER,
    service_zone_id: set.service_zones[0].id,
    shipping_profile_id: shippingProfileId,
    type: { label: "Padrão", description: "Entrega padrão", code: "standard" },
    prices: [{ currency_code: profile.currency, amount: testShipping.amount }],
    rules: [
      { attribute: "enabled_in_store", operator: "eq", value: "true" },
      { attribute: "is_return", operator: "eq", value: "false" },
    ],
    metadata: { delivery_days: testShipping.deliveryDays },
  }
  await createShippingOptionsWorkflow(container).run({ input: [option] })
  logger.info(`Opção de entrega criada: ${testShipping.name}`)
}
