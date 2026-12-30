import type { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import {
  createApiKeysWorkflow,
  createRegionsWorkflow,
  createSalesChannelsWorkflow,
  createShippingOptionsWorkflow,
  createShippingProfilesWorkflow,
  createStockLocationsWorkflow,
  deleteShippingOptionsWorkflow,
  createStoresWorkflow,
  createTaxRegionsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
  linkSalesChannelsToStockLocationWorkflow,
  updateRegionsWorkflow,
  updateShippingOptionsWorkflow,
  updateStockLocationsWorkflow,
  updateStoresWorkflow,
} from "@medusajs/medusa/core-flows"
import { MELHORENVIO_PROVIDER_ID } from "../../modules/melhorenvio-fulfillment"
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
/** Opção de preço fixo que o seed criava antes do frete calculado. */
const LEGACY_TEST_OPTION = "Entrega de teste [FICTÍCIO]"

const ids = (items: ({ id: string } | null | undefined)[] | null | undefined) =>
  (items ?? []).flatMap((item) => (item ? [item.id] : []))

/**
 * Configura loja, canal de venda, chave publicável, região, regiões fiscais e
 * local de estoque a partir do perfil. Idempotente: cada entidade é procurada
 * pelo nome (ou país, nas regiões fiscais) antes de ser criada, e os vínculos
 * só são criados quando faltam. O endereço do local e as opções de entrega do
 * Melhor Envio seguem o perfil: são atualizados quando diferem dele.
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
    fields: ["id", "address.*", "sales_channels.id", "fulfillment_providers.id"],
    filters: { name: profile.stockLocation.name },
  })
  const address = {
    ...profile.stockLocation.address,
    country_code: profile.stockLocation.address.country_code.toUpperCase(),
  }
  let stockLocationId: string
  let locationChannelIds: string[]
  let locationProviderIds: string[]
  if (existingLocation) {
    stockLocationId = existingLocation.id
    locationChannelIds = ids(existingLocation.sales_channels)
    locationProviderIds = ids(existingLocation.fulfillment_providers)
    const current: Record<string, unknown> = existingLocation.address ?? {}
    if (Object.entries(address).some(([key, value]) => current[key] !== value)) {
      await updateStockLocationsWorkflow(container).run({
        input: { selector: { id: stockLocationId }, update: { address } },
      })
      logger.info(`Endereço atualizado: ${profile.stockLocation.name}`)
    }
  } else {
    const {
      result: [location],
    } = await createStockLocationsWorkflow(container).run({
      input: {
        locations: [
          { name: profile.stockLocation.name, address },
        ],
      },
    })
    stockLocationId = location.id
    locationChannelIds = []
    locationProviderIds = []
    logger.info(`Local de estoque criado: ${profile.stockLocation.name}`)
  }
  // O provider do Melhor Envio só existe com o token configurado.
  const providerIds = env.melhorenvio
    ? [MANUAL_FULFILLMENT_PROVIDER, MELHORENVIO_PROVIDER_ID]
    : [MANUAL_FULFILLMENT_PROVIDER]
  for (const providerId of providerIds) {
    if (!locationProviderIds.includes(providerId)) {
      await link.create({
        [Modules.STOCK_LOCATION]: { stock_location_id: stockLocationId },
        [Modules.FULFILLMENT]: { fulfillment_provider_id: providerId },
      })
    }
  }
  if (!locationChannelIds.includes(salesChannelId)) {
    await linkSalesChannelsToStockLocationWorkflow(container).run({
      input: { id: stockLocationId, add: [salesChannelId] },
    })
  }

  // ---- Entrega ---------------------------------------------------------------
  const shippingProfileId = await ensureShippingProfile(container)
  const serviceZoneId = await ensureServiceZone(container, profile, stockLocationId)
  await removeLegacyTestOption(container)
  if (env.melhorenvio) {
    await ensureShippingOptions(container, profile, serviceZoneId, shippingProfileId)
  } else {
    logger.warn("Sem MELHORENVIO_TOKEN: opções de entrega não criadas.")
  }

  logger.info(`Loja "${profile.storeName}" pronta. Chave publicável: ${publishableKey}`)

  return { regionId, salesChannelId, publishableKey, stockLocationId }
}

/** Em bancos migrados, o perfil padrão já vem de uma migration-script do core. */
async function ensureShippingProfile(
  container: MedusaContainer
): Promise<string> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const {
    data: [existing],
  } = await query.graph({
    entity: "shipping_profile",
    fields: ["id"],
    filters: { type: "default" },
  })
  if (existing) {
    return existing.id
  }
  const {
    result: [shippingProfile],
  } = await createShippingProfilesWorkflow(container).run({
    input: { data: [{ name: "Default Shipping Profile", type: "default" }] },
  })
  return shippingProfile.id
}

/**
 * A zona de atendimento do local. O conjunto é o de envio já vinculado ao local,
 * qualquer que seja o nome dele; sem vínculo, um antigo com o nome
 * `<local> - envio`; sem nenhum, é criado com uma zona nos países da região.
 */
async function ensureServiceZone(
  container: MedusaContainer,
  profile: StoreProfile,
  stockLocationId: string
): Promise<string> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const link = container.resolve(ContainerRegistrationKeys.LINK)
  const fulfillment = container.resolve(Modules.FULFILLMENT)
  const setName = `${profile.stockLocation.name} - envio`

  const {
    data: [location],
  } = await query.graph({
    entity: "stock_location",
    fields: [
      "fulfillment_sets.id",
      "fulfillment_sets.name",
      "fulfillment_sets.type",
      "fulfillment_sets.service_zones.id",
    ],
    filters: { id: stockLocationId },
  })
  type LinkedSet = {
    name: string
    type: string
    service_zones?: ({ id: string } | null)[] | null
  }
  const linked = ((location.fulfillment_sets ?? []) as (LinkedSet | null)[])
    .filter((set): set is LinkedSet => set?.type === "shipping")
  let set: LinkedSet | undefined =
    linked.find((s) => s.name === setName) ?? linked[0]

  if (!set) {
    const [legacy] = await fulfillment.listFulfillmentSets(
      { name: setName },
      { relations: ["service_zones"] }
    )
    const found =
      legacy ??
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
    await link.create({
      [Modules.STOCK_LOCATION]: { stock_location_id: stockLocationId },
      [Modules.FULFILLMENT]: { fulfillment_set_id: found.id },
    })
    set = found
  }

  const [zoneId] = ids(set.service_zones)
  if (!zoneId) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      `O local "${profile.stockLocation.name}" não tem zona de atendimento no conjunto "${set.name}". Crie a zona no admin, nas configurações de locais e envio, e rode o seed de novo.`
    )
  }
  return zoneId
}

async function removeLegacyTestOption(
  container: MedusaContainer
): Promise<void> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "shipping_option",
    fields: ["id"],
    filters: {
      name: LEGACY_TEST_OPTION,
      provider_id: MANUAL_FULFILLMENT_PROVIDER,
    },
  })
  if (data.length) {
    await deleteShippingOptionsWorkflow(container).run({
      input: { ids: data.map((option) => option.id) },
    })
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .info(`Opção de entrega apagada: ${LEGACY_TEST_OPTION}`)
  }
}

/**
 * Uma opção de preço calculado por serviço do perfil, procurada pelo id do
 * serviço. A existente é atualizada quando nome, dados ou rótulos mudam.
 */
async function ensureShippingOptions(
  container: MedusaContainer,
  profile: StoreProfile,
  serviceZoneId: string,
  shippingProfileId: string
): Promise<void> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data: existing } = await query.graph({
    entity: "shipping_option",
    fields: [
      "id",
      "name",
      "data",
      "type.id",
      "type.label",
      "type.description",
      "type.code",
    ],
    filters: { provider_id: MELHORENVIO_PROVIDER_ID },
  })

  for (const service of profile.shipping?.melhorEnvio?.services ?? []) {
    const name = `${service.carrier} ${service.name}`
    const data = { service_id: service.id }
    const type = {
      label: service.name,
      description: name,
      code: `me-${service.id}`,
    }
    const option = existing.find(
      (o) => Number(o.data?.service_id) === service.id
    )

    if (!option) {
      await createShippingOptionsWorkflow(container).run({
        input: [
          {
            name,
            data,
            type,
            price_type: "calculated",
            provider_id: MELHORENVIO_PROVIDER_ID,
            service_zone_id: serviceZoneId,
            shipping_profile_id: shippingProfileId,
            rules: [
              { attribute: "enabled_in_store", operator: "eq", value: "true" },
              { attribute: "is_return", operator: "eq", value: "false" },
            ],
          },
        ],
      })
      logger.info(`Opção de entrega criada: ${name}`)
      continue
    }

    // O id do serviço é o único dado que a loja grava; o Medusa mescla `data`.
    const sameData = option.data?.service_id === service.id
    const sameType =
      option.type.label === type.label &&
      option.type.description === type.description &&
      option.type.code === type.code
    if (option.name === name && sameData && sameType) {
      continue
    }
    if (option.name !== name || !sameData) {
      await updateShippingOptionsWorkflow(container).run({
        input: [{ id: option.id, name, data }],
      })
    }
    // A atualização da opção ignora `type`: os rótulos são gravados no tipo.
    if (!sameType) {
      await container
        .resolve(Modules.FULFILLMENT)
        .updateShippingOptionTypes(option.type.id, type)
    }
    logger.info(`Opção de entrega atualizada: ${name}`)
  }
}
