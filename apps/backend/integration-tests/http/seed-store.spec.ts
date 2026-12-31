import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { seedStore } from "../../src/lib/seed/seed-store"
import { seedDemoCatalog } from "../../src/lib/seed/seed-demo-catalog"
import { loadStoreProfile } from "../../src/lib/store-profile"
import seedDemoProducts from "../../src/scripts/seed-demo-products"
import seedStoreScript from "../../src/scripts/seed-store"
import { PRODUCT_SPECS_MODULE } from "../../src/modules/product-specs"
import ProductSpecsModuleService from "../../src/modules/product-specs/service"
import { WHOLESALE_MODULE } from "../../src/modules/wholesale"
import WholesaleModuleService from "../../src/modules/wholesale/service"
import { upsertProductSpecsWorkflow } from "../../src/workflows/product-specs/upsert-product-specs"
import { saveWholesaleTiersWorkflow } from "../../src/workflows/wholesale/save-tiers"
import { createShippingOptionsWorkflow, updateProductsWorkflow, updateProductVariantsWorkflow, updateRegionsWorkflow } from "@medusajs/medusa/core-flows"
import { TIERS, tierPrices } from "../helpers/wholesale"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

jest.setTimeout(120_000)
const profile = loadStoreProfile(`${__dirname}/../../../../stores/yespack/profile.json`)

/** Roda `fn` com uma configuração válida de produção e restaura o ambiente. */
const withProductionEnv = async (fn: () => Promise<unknown>) => {
  const saved = { ...process.env }
  Object.assign(process.env, {
    NODE_ENV: "production",
    REDIS_URL: "redis://localhost:6380/0",
    JWT_SECRET: "x".repeat(48),
    COOKIE_SECRET: "y".repeat(48),
    STORE_SERVER_SECRET: "z".repeat(48),
    STORE_PUBLIC_URL: "https://loja.invalid",
    MERCADOPAGO_API_URL: "https://api.mercadopago.com",
    S3_FILE_BUCKET: "balde-de-teste",
    S3_FILE_URL: "https://arquivos.loja.invalid",
    S3_REGION: "us-east-1",
    // O SES falso da suíte (test-env.js) não vale em produção.
    SES_ENDPOINT: "",
  })
  try {
    await fn()
  } finally {
    for (const key of Object.keys(process.env)) {
      if (!(key in saved)) {
        delete process.env[key]
      }
    }
    Object.assign(process.env, saved)
  }
}

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    const countRows = async (table: string, where: Record<string, string>) => {
      const [{ count }] = await getContainer().resolve(ContainerRegistrationKeys.PG_CONNECTION)(table).where(where).whereNull("deleted_at").count("* as count")
      return Number(count)
    }

    it("cria região Brasil em BRL, canal, chave e local", async () => {
      const container = getContainer()
      const r = await seedStore(container, profile)
      const query = container.resolve(ContainerRegistrationKeys.QUERY)
      const { data: [region] } = await query.graph({ entity: "region", fields: ["currency_code", "countries.iso_2"], filters: { id: r.regionId } })
      expect(region.currency_code).toBe("brl")
      expect(region.countries.map((c: any) => c.iso_2)).toEqual(["br"])
      expect(r.publishableKey).toMatch(/^pk_/)
    })
    it("rodar duas vezes não duplica nada", async () => {
      const container = getContainer()
      const a = await seedStore(container, profile)
      const b = await seedStore(container, profile)
      expect(b).toEqual(a)
      const query = container.resolve(ContainerRegistrationKeys.QUERY)
      const { data: regions } = await query.graph({ entity: "region", fields: ["id"] })
      expect(regions).toHaveLength(1)

      const { data: channels } = await query.graph({ entity: "sales_channel", fields: ["id"], filters: { name: profile.salesChannel.name } })
      expect(channels.map((c: any) => c.id)).toEqual([a.salesChannelId])
      const { data: keys } = await query.graph({ entity: "api_key", fields: ["id", "token"], filters: { title: profile.publishableKeyTitle, type: "publishable" } })
      expect(keys.map((k: any) => k.token)).toEqual([a.publishableKey])
      const { data: locations } = await query.graph({ entity: "stock_location", fields: ["id"], filters: { name: profile.stockLocation.name } })
      expect(locations.map((l: any) => l.id)).toEqual([a.stockLocationId])
      const { data: taxRegions } = await query.graph({ entity: "tax_region", fields: ["country_code"], filters: { parent_id: null } })
      expect(taxRegions.map((t: any) => t.country_code).sort()).toEqual([...profile.region.countries].sort())

      expect(await countRows("publishable_api_key_sales_channel", { publishable_key_id: keys[0].id, sales_channel_id: a.salesChannelId })).toBe(1)
      expect(await countRows("sales_channel_stock_location", { stock_location_id: a.stockLocationId, sales_channel_id: a.salesChannelId })).toBe(1)
    })
    it("seed:store configura a loja sem produtos e imprime os pagamentos", async () => {
      const write = jest.spyOn(process.stdout, "write")
      try {
        await seedStoreScript({ container: getContainer(), args: [] })
        await seedStoreScript({ container: getContainer(), args: [] })
        expect(write).toHaveBeenCalledWith(
          expect.stringMatching(/^Pagamentos da região: .*pp_mercadopago_mercadopago/)
        )
      } finally {
        write.mockRestore()
      }
      const query = getContainer().resolve(ContainerRegistrationKeys.QUERY)
      expect((await query.graph({ entity: "product", fields: ["id"] })).data).toEqual([])
    })

    describe("loja do perfil", () => {
      const stores = async () => {
        const query = getContainer().resolve(ContainerRegistrationKeys.QUERY)
        const { data } = await query.graph({ entity: "store", fields: ["id", "name", "metadata"] })
        return data as any[]
      }
      const storeService = () => getContainer().resolve(Modules.STORE)

      it("marca a loja com o slug do perfil e a reencontra depois de renomeada", async () => {
        await seedStore(getContainer(), profile)
        const [store] = await stores()
        expect(store.metadata).toMatchObject({ profile_slug: profile.slug })

        await storeService().updateStores(store.id, { name: "Nome trocado no admin" })
        await seedStore(getContainer(), profile)

        expect((await stores()).map((s) => [s.id, s.name])).toEqual([[store.id, profile.storeName]])
      })

      it("escolhe pelo slug antes do nome e preserva o resto do metadata", async () => {
        await seedStore(getContainer(), profile)
        const [marked] = await stores()
        await storeService().updateStores(marked.id, {
          name: "Renomeada",
          metadata: { profile_slug: profile.slug, outra: "chave" },
        })
        const homonym = await storeService().createStores({ name: profile.storeName })

        await seedStore(getContainer(), profile)

        const byId = Object.fromEntries((await stores()).map((s) => [s.id, s]))
        expect(byId[marked.id]).toMatchObject({
          name: profile.storeName,
          metadata: { profile_slug: profile.slug, outra: "chave" },
        })
        expect(byId[homonym.id].metadata?.profile_slug).toBeUndefined()
      })

      it("sem o slug, encontra pelo nome e grava o slug", async () => {
        const other = await storeService().createStores({ name: "Outra loja" })
        const named = await storeService().createStores({ name: profile.storeName })

        await seedStore(getContainer(), profile)

        const byId = Object.fromEntries((await stores()).map((s) => [s.id, s]))
        expect(byId[named.id].metadata).toMatchObject({ profile_slug: profile.slug })
        expect(byId[other.id].name).toBe("Outra loja")
      })
    })

    describe("pagamentos da região", () => {
      const MP = "pp_mercadopago_mercadopago"
      const providers = async (regionId: string) => {
        const query = getContainer().resolve(ContainerRegistrationKeys.QUERY)
        const { data: [region] } = await query.graph({ entity: "region", fields: ["payment_providers.id"], filters: { id: regionId } })
        return (region.payment_providers ?? []).map((p: any) => p.id).sort()
      }

      it("liga o Mercado Pago e rodar de novo não duplica", async () => {
        const { regionId } = await seedStore(getContainer(), profile)
        await seedStore(getContainer(), profile)

        expect(await providers(regionId)).toEqual([MP, "pp_system_default"])
        expect(await countRows("region_payment_provider", { region_id: regionId })).toBe(2)
      })

      it("numa região já existente, liga o que falta e em produção tira o pagamento de teste", async () => {
        const container = getContainer()
        const { regionId } = await seedStore(container, profile)
        await updateRegionsWorkflow(container).run({
          input: { selector: { id: regionId }, update: { payment_providers: ["pp_system_default"] } },
        })

        await seedStore(container, profile)
        expect(await providers(regionId)).toEqual([MP, "pp_system_default"])

        await withProductionEnv(async () => {
          await seedStore(container, profile)
          await seedStore(container, profile)
        })
        expect(await providers(regionId)).toEqual([MP])
      })
    })

    describe("entrega pelo Melhor Envio", () => {
      const PROVIDER = "melhorenvio_melhorenvio"
      const NAMES = ["Correios PAC", "Correios SEDEX", "Jadlog .Com", "Jadlog .Package"]
      const SET_NAME = `${profile.stockLocation.name} - envio`
      const query = () => getContainer().resolve(ContainerRegistrationKeys.QUERY)
      const fulfillment = () => getContainer().resolve(Modules.FULFILLMENT)

      const listEntities = async () => {
        const [{ data: sets }, { data: options }, { data: shippingProfiles }] = await Promise.all([
          query().graph({
            entity: "fulfillment_set",
            fields: ["id", "name", "type", "service_zones.id", "service_zones.geo_zones.country_code"],
          }),
          query().graph({
            entity: "shipping_option",
            fields: ["id", "name", "price_type", "provider_id", "data", "service_zone_id", "shipping_profile_id", "type.label", "type.description", "type.code", "prices.id"],
          }),
          query().graph({ entity: "shipping_profile", fields: ["id", "type"] }),
        ])
        const sorted = [...(options as any[])].sort((a, b) => a.name.localeCompare(b.name))
        return { sets, options: sorted, shippingProfiles } as any
      }

      const address = async (id: string) => {
        const { data: [location] } = await query().graph({ entity: "stock_location", fields: ["address.*"], filters: { id } })
        return location.address as any
      }

      /** Local do perfil criado antes do seed, sem endereço completo. */
      const createBareLocation = () =>
        getContainer()
          .resolve(Modules.STOCK_LOCATION)
          .createStockLocations({
            name: profile.stockLocation.name,
            address: { city: "São Paulo", country_code: "BR", address_1: "" },
          })

      const linkSet = (stockLocationId: string, fulfillmentSetId: string) =>
        getContainer().resolve(ContainerRegistrationKeys.LINK).create({
          [Modules.STOCK_LOCATION]: { stock_location_id: stockLocationId },
          [Modules.FULFILLMENT]: { fulfillment_set_id: fulfillmentSetId },
        })

      const expectedAddress = { ...profile.stockLocation.address, country_code: "BR" }

      it("o local tem o endereço de origem do perfil", async () => {
        const { stockLocationId } = await seedStore(getContainer(), profile)

        expect(await address(stockLocationId)).toMatchObject(expectedAddress)
      })

      it("um local já existente sem CEP ganha o endereço do perfil", async () => {
        const location = await createBareLocation()

        const { stockLocationId } = await seedStore(getContainer(), profile)
        await seedStore(getContainer(), profile)

        expect(stockLocationId).toBe(location.id)
        expect(await address(stockLocationId)).toMatchObject(expectedAddress)
      })

      it("cria a área br, o perfil padrão e uma opção calculada por serviço", async () => {
        const { stockLocationId } = await seedStore(getContainer(), profile)

        const { sets, options, shippingProfiles } = await listEntities()
        expect(sets).toHaveLength(1)
        expect(sets[0]).toMatchObject({ name: SET_NAME, type: "shipping" })
        expect(sets[0].service_zones).toHaveLength(1)
        expect(sets[0].service_zones[0].geo_zones.map((z: any) => z.country_code)).toEqual(["br"])
        expect(await countRows("location_fulfillment_set", { stock_location_id: stockLocationId, fulfillment_set_id: sets[0].id })).toBe(1)
        expect(shippingProfiles.map((p: any) => p.type)).toEqual(["default"])
        expect(options.map((o: any) => o.name)).toEqual(NAMES)
        expect(options[0]).toMatchObject({
          price_type: "calculated",
          provider_id: PROVIDER,
          data: { service_id: 1 },
          service_zone_id: sets[0].service_zones[0].id,
          shipping_profile_id: shippingProfiles[0].id,
          type: { label: "PAC", description: "Correios PAC", code: "me-1" },
        })
        expect(options.map((o: any) => o.data.service_id)).toEqual([1, 2, 4, 3])
        expect(options.flatMap((o: any) => o.prices ?? [])).toEqual([])
      })

      it("rodar de novo não duplica e atualiza a opção existente", async () => {
        await seedStore(getContainer(), profile)
        const before = (await listEntities()).options
        await fulfillment().updateShippingOptions(before[1].id, { name: "Nome antigo" })
        const services = profile.shipping!.melhorEnvio!.services.map((s) =>
          s.id === 1 ? { ...s, name: "PAC Mini" } : s
        )

        await seedStore(getContainer(), { ...profile, shipping: { melhorEnvio: { services } } })

        const after = (await listEntities()).options
        expect(after.map((o: any) => [o.id, o.name, o.data.service_id])).toEqual(
          before.map((o: any) => [o.id, o.data.service_id === 1 ? "Correios PAC Mini" : o.name, o.data.service_id])
        )
        expect(after.find((o: any) => o.data.service_id === 1).type).toMatchObject({
          label: "PAC Mini",
          description: "Correios PAC Mini",
          code: "me-1",
        })
      })

      it("corrige os dados de uma opção existente", async () => {
        await seedStore(getContainer(), profile)
        const [pac] = (await listEntities()).options
        await fulfillment().updateShippingOptions(pac.id, { data: { service_id: "1" } })

        await seedStore(getContainer(), profile)

        const { options } = await listEntities()
        expect(options).toHaveLength(4)
        expect(options[0]).toMatchObject({ id: pac.id, data: { service_id: 1 } })
      })

      it("apaga a entrega de teste de um banco que já a tem", async () => {
        await seedStore(getContainer(), profile)
        const { sets, shippingProfiles } = await listEntities()
        await createShippingOptionsWorkflow(getContainer()).run({
          input: [
            {
              name: "Entrega de teste [FICTÍCIO]",
              price_type: "flat",
              provider_id: "manual_manual",
              service_zone_id: sets[0].service_zones[0].id,
              shipping_profile_id: shippingProfiles[0].id,
              type: { label: "Padrão", description: "Entrega padrão", code: "standard" },
              prices: [{ currency_code: "brl", amount: 25 }],
            },
          ],
        })

        await seedStore(getContainer(), profile)

        expect((await listEntities()).options.map((o: any) => o.name)).toEqual(NAMES)
      })

      it("acha o fulfillment set pelo vínculo com o local, mesmo renomeado", async () => {
        const location = await createBareLocation()
        const set = await fulfillment().createFulfillmentSets({
          name: "Envio renomeado no admin",
          type: "shipping",
          service_zones: [{ name: "Zona do admin", geo_zones: [{ type: "country", country_code: "br" }] }],
        })
        await linkSet(location.id, set.id)

        await seedStore(getContainer(), profile)

        const { sets, options } = await listEntities()
        expect(sets.map((s: any) => s.id)).toEqual([set.id])
        expect(new Set(options.map((o: any) => o.service_zone_id))).toEqual(new Set([set.service_zones[0].id]))
      })

      it("aproveita e vincula um set antigo que só tem o nome", async () => {
        const set = await fulfillment().createFulfillmentSets({
          name: SET_NAME,
          type: "shipping",
          service_zones: [{ name: "Zona antiga", geo_zones: [{ type: "country", country_code: "br" }] }],
        })

        const { stockLocationId } = await seedStore(getContainer(), profile)

        expect((await listEntities()).sets.map((s: any) => s.id)).toEqual([set.id])
        expect(await countRows("location_fulfillment_set", { stock_location_id: stockLocationId, fulfillment_set_id: set.id })).toBe(1)
      })

      it("local sem zona de atendimento dá erro que diz o que fazer", async () => {
        const location = await createBareLocation()
        const set = await fulfillment().createFulfillmentSets({ name: SET_NAME, type: "shipping" })
        await linkSet(location.id, set.id)

        await expect(seedStore(getContainer(), profile)).rejects.toThrow(
          `O local "${profile.stockLocation.name}" não tem zona de atendimento no conjunto "${SET_NAME}".`
        )
      })

      it("um carrinho da região Brasil lista as opções calculadas", async () => {
        const { regionId, publishableKey } = await seedStore(getContainer(), profile)
        const headers = { headers: { "x-publishable-api-key": publishableKey } }
        const { data: { cart } } = await api.post("/store/carts", { region_id: regionId }, headers)

        const { data } = await api.get(`/store/shipping-options?cart_id=${cart.id}`, headers)

        expect(data.shipping_options.map((o: any) => [o.name, o.price_type]).sort()).toEqual(
          NAMES.map((name) => [name, "calculated"])
        )
      })

      it("sem MELHORENVIO_TOKEN não cria opções e avisa", async () => {
        const warn = jest.spyOn(getContainer().resolve(ContainerRegistrationKeys.LOGGER), "warn")
        const token = process.env.MELHORENVIO_TOKEN
        delete process.env.MELHORENVIO_TOKEN
        try {
          await seedStore(getContainer(), profile)
          expect(warn).toHaveBeenCalledWith(expect.stringContaining("MELHORENVIO_TOKEN"))
        } finally {
          process.env.MELHORENVIO_TOKEN = token
          warn.mockRestore()
        }

        expect((await listEntities()).options).toEqual([])
      })
    })

    it("catálogo fictício é idempotente e marcado", async () => {
      const container = getContainer()
      await seedStore(container, profile)
      expect(await seedDemoCatalog(container, profile)).toEqual({ created: 3, skipped: 0 })
      expect(await seedDemoCatalog(container, profile)).toEqual({ created: 0, skipped: 3 })
      const query = container.resolve(ContainerRegistrationKeys.QUERY)
      const { data: products } = await query.graph({ entity: "product", fields: ["title"] })
      expect(products).toHaveLength(3)
      expect(products.every((p: any) => p.title.startsWith("[FICTÍCIO]"))).toBe(true)
    })
    it("rerun repara estoque e vínculo de canal faltando", async () => {
      const container = getContainer()
      const { stockLocationId, salesChannelId } = await seedStore(container, profile)
      await seedDemoCatalog(container, profile)
      const query = container.resolve(ContainerRegistrationKeys.QUERY)
      const { data: [product] } = await query.graph({
        entity: "product",
        fields: ["id", "variants.inventory_items.inventory_item_id"],
        filters: { handle: "ficticio-caixa-8x8x3" },
      })
      const inventoryItemId = product.variants?.[0]?.inventory_items?.[0]?.inventory_item_id
      if (!inventoryItemId) {
        throw new Error("variante do produto fictício sem item de estoque")
      }

      // Simula uma execução que parou depois de criar o produto.
      const inventory = container.resolve(Modules.INVENTORY)
      const levels = await inventory.listInventoryLevels({ inventory_item_id: inventoryItemId, location_id: stockLocationId })
      expect(levels).toHaveLength(1)
      await inventory.deleteInventoryLevels(levels.map((l) => l.id))
      await container.resolve(ContainerRegistrationKeys.LINK).dismiss({
        [Modules.PRODUCT]: { product_id: product.id },
        [Modules.SALES_CHANNEL]: { sales_channel_id: salesChannelId },
      })
      expect(await countRows("product_sales_channel", { product_id: product.id, sales_channel_id: salesChannelId })).toBe(0)

      expect(await seedDemoCatalog(container, profile)).toEqual({ created: 0, skipped: 3 })

      const repaired = await inventory.listInventoryLevels({ inventory_item_id: inventoryItemId, location_id: stockLocationId })
      expect(repaired.map((l) => Number(l.stocked_quantity))).toEqual([1000])
      expect(await countRows("product_sales_channel", { product_id: product.id, sales_channel_id: salesChannelId })).toBe(1)
    })
    it("preços BRL ficam em reais decimais (não centavos)", async () => {
      const container = getContainer()
      const { regionId, publishableKey } = await seedStore(container, profile)
      await seedDemoCatalog(container, profile)
      const query = container.resolve(ContainerRegistrationKeys.QUERY)
      const { data: variants } = await query.graph({
        entity: "product_variant",
        fields: ["sku", "prices.amount", "prices.currency_code", "prices.min_quantity"],
      })
      const bySku = Object.fromEntries(
        variants.map((v: any) => [
          v.sku,
          v.prices
            .map((p: any) => [p.currency_code, Number(p.amount), p.min_quantity === null ? null : Number(p.min_quantity)])
            .sort((a: any, b: any) => (a[2] ?? 0) - (b[2] ?? 0)),
        ])
      )
      // Preço base e as duas faixas de atacado de demonstração (-10% e -18%).
      expect(bySku).toEqual({
        "FICT-0808-03": [["brl", 1.2, null], ["brl", 1.08, 50], ["brl", 0.98, 200]],
        "FICT-1512-04": [["brl", 2.5, null], ["brl", 2.25, 50], ["brl", 2.05, 200]],
        "FICT-1915-06": [["brl", 3.9, null], ["brl", 3.51, 50], ["brl", 3.2, 200]],
      })

      // A Store API (o que a vitrine exibe) devolve o mesmo valor em reais.
      const res = await api.get(
        `/store/products?handle=ficticio-caixa-8x8x3&region_id=${regionId}&fields=*variants.calculated_price`,
        { headers: { "x-publishable-api-key": publishableKey } }
      )
      expect(res.status).toBe(200)
      const price = res.data.products[0].variants[0].calculated_price
      expect(price.currency_code).toBe("brl")
      expect(price.calculated_amount).toBe(1.2)
    })

    describe("seed:demo com dados técnicos e atacado", () => {
      const seedDemo = () => seedDemoProducts({ container: getContainer(), args: [] })
      const specsService = () => getContainer().resolve<ProductSpecsModuleService>(PRODUCT_SPECS_MODULE)
      const wholesaleService = () => getContainer().resolve<WholesaleModuleService>(WHOLESALE_MODULE)

      const demoVariant = async (sku: string) => {
        const query = getContainer().resolve(ContainerRegistrationKeys.QUERY)
        const { data: [variant] } = await query.graph({
          entity: "product_variant",
          fields: ["id", "product_id", "weight", "length", "width", "height"],
          filters: { sku },
        })
        return variant as any
      }

      const storeHeaders = async () => {
        const { publishableKey } = await seedStore(getContainer(), profile)
        return { headers: { "x-publishable-api-key": publishableKey } }
      }

      const storeSpec = async (sku: string) => {
        const variant = await demoVariant(sku)
        const res = await api.get(`/store/products/${variant.product_id}/specs`, await storeHeaders())
        return res.data.variants.find((v: any) => v.variant_id === variant.id)
      }

      it("grava atributos, especificações, medidas de expedição e faixas", async () => {
        const logger = getContainer().resolve(ContainerRegistrationKeys.LOGGER)
        const info = jest.spyOn(logger, "info")
        await seedDemo()
        expect(info).toHaveBeenCalledWith("Faixas de atacado [FICTÍCIO] — substitua no admin.")
        info.mockRestore()

        const attributes = await specsService().listAttributeValues({}, { take: null })
        expect(attributes.map((a) => [a.kind, a.label, a.status]).sort()).toEqual([
          ["color", "Branca [FICTÍCIO]", "active"],
          ["material", "Kraft [FICTÍCIO]", "active"],
          ["material", "Papel cartão [FICTÍCIO]", "active"],
          ["window_type", "Sem visor [FICTÍCIO]", "active"],
        ])

        for (const sku of ["FICT-0808-03", "FICT-1512-04", "FICT-1915-06"]) {
          const { spec, weight, length, width, height } = await storeSpec(sku)
          expect(spec).toMatchObject({ min_quantity: 10, step_quantity: 5, production_days: 3 })
          expect(spec.material.label).toMatch(/\[FICTÍCIO\]$/)
          expect(spec.color.label).toBe("Branca [FICTÍCIO]")
          expect(spec.window_type.label).toBe("Sem visor [FICTÍCIO]")
          for (const value of [spec.assembled_length_cm, spec.assembled_width_cm, spec.assembled_height_cm, weight, length, width, height]) {
            expect(value).toBeGreaterThan(0)
          }
        }
        // Só uma variante sobrescreve a gramatura do produto.
        expect((await storeSpec("FICT-0808-03")).spec.grammage_gsm).toBe(300)
        expect((await storeSpec("FICT-1915-06")).spec.grammage_gsm).toBe(350)

        const variant = await demoVariant("FICT-0808-03")
        const res = await api.get(`/store/wholesale/variants?ids=${variant.id}`, await storeHeaders())
        expect(res.data.variants[0].tiers).toEqual([
          { min_quantity: 50, max_quantity: 199, amount: 1.08 },
          { min_quantity: 200, max_quantity: null, amount: 0.98 },
        ])
      })

      it("um segundo seed:demo não duplica nada", async () => {
        await seedDemo()
        await seedDemo()
        expect(await specsService().listAttributeValues({}, { take: null })).toHaveLength(4)
        expect(await specsService().listProductSpecs({}, { take: null })).toHaveLength(3)
        expect(await specsService().listVariantSpecs({}, { take: null })).toHaveLength(1)
        expect(await wholesaleService().listWholesaleTiers({}, { take: null })).toHaveLength(2)
        const variant = await demoVariant("FICT-0808-03")
        expect(await tierPrices(getContainer(), variant.id)).toHaveLength(2)
      })

      const demoCatalog = async () => {
        const query = getContainer().resolve(ContainerRegistrationKeys.QUERY)
        const { data } = await query.graph({
          entity: "product",
          fields: ["id", "handle", "categories.handle", "collection.handle"],
        })
        return Object.fromEntries(
          data.map((p: any) => [
            p.handle,
            {
              id: p.id as string,
              categories: (p.categories ?? []).map((c: any) => c.handle).sort(),
              collection: p.collection?.handle ?? null,
            },
          ])
        )
      }

      it("cria categorias e a coleção destaque visíveis na loja", async () => {
        await seedDemo()
        const headers = await storeHeaders()

        const docinhos = await api.get("/store/product-categories?handle=docinhos", headers)
        expect(docinhos.data.product_categories).toHaveLength(1)
        const all = await api.get("/store/product-categories?order=rank", headers)
        expect(all.data.product_categories.map((c: any) => [c.handle, c.name])).toEqual([
          ["docinhos", "Docinhos [FICTÍCIO]"],
          ["ovo-de-colher", "Ovo de colher [FICTÍCIO]"],
          ["caixas-para-presente", "Caixas para presente [FICTÍCIO]"],
          ["brownies-e-bombons", "Brownies e bombons [FICTÍCIO]"],
          ["flores-e-cachepos", "Flores e cachepôs [FICTÍCIO]"],
          ["com-visor", "Com visor [FICTÍCIO]"],
        ])

        const { data: { collections } } = await api.get("/store/collections?handle[]=destaque", headers)
        expect(collections.map((c: any) => c.title)).toEqual(["Destaque [FICTÍCIO]"])
        const featured = await api.get(`/store/products?collection_id[]=${collections[0].id}`, headers)
        expect(featured.data.products.map((p: any) => p.handle).sort()).toEqual([
          "ficticio-caixa-15x12x4",
          "ficticio-caixa-19x15x6",
          "ficticio-caixa-8x8x3",
        ])

        const products = await demoCatalog()
        expect(products["ficticio-caixa-8x8x3"].categories).toEqual(["docinhos"])
        expect(products["ficticio-caixa-15x12x4"].categories).toEqual(["caixas-para-presente", "ovo-de-colher"])
        expect(products["ficticio-caixa-19x15x6"].categories).toEqual(["caixas-para-presente", "com-visor"])
      })

      it("um segundo seed:demo mantém categorias, coleção e vínculos", async () => {
        await seedDemo()
        await seedDemo()
        const service = getContainer().resolve(Modules.PRODUCT)
        expect(await service.listProductCategories({}, { take: null })).toHaveLength(6)
        expect(await service.listProductCollections({}, { take: null })).toHaveLength(1)
        expect((await demoCatalog())["ficticio-caixa-15x12x4"].categories).toHaveLength(2)
      })

      it("rodar de novo não desfaz a categoria e a coleção escolhidas no admin", async () => {
        await seedDemo()
        const service = getContainer().resolve(Modules.PRODUCT)
        const [category] = await service.listProductCategories({ handle: "brownies-e-bombons" })
        const [collection] = await service.createProductCollections([
          { title: "[FICTÍCIO] Outra", handle: "outra" },
        ])
        const { id } = (await demoCatalog())["ficticio-caixa-8x8x3"]
        await updateProductsWorkflow(getContainer()).run({
          input: { products: [{ id, category_ids: [category.id], collection_id: collection.id }] },
        })

        await seedDemo()

        expect((await demoCatalog())["ficticio-caixa-8x8x3"]).toMatchObject({
          categories: ["brownies-e-bombons"],
          collection: "outra",
        })
      })

      it("rodar de novo não sobrescreve o que foi editado no admin e repõe medidas ausentes", async () => {
        await seedDemo()
        const variant = await demoVariant("FICT-0808-03")
        await upsertProductSpecsWorkflow(getContainer()).run({
          input: { product_id: variant.product_id, product: { min_quantity: 20 } },
        })
        const ownTiers = [{ ...TIERS[0], max_quantity: null, discount_percent: 5 }]
        await saveWholesaleTiersWorkflow(getContainer()).run({ input: { tiers: ownTiers } })
        // Produto criado pelo seed antigo: sem medidas de expedição.
        const other = await demoVariant("FICT-1512-04")
        await updateProductVariantsWorkflow(getContainer()).run({
          input: { product_variants: [{ id: other.id, weight: null, length: null, width: null, height: null }] },
        })
        const edited = await demoVariant("FICT-1915-06")
        await updateProductVariantsWorkflow(getContainer()).run({
          input: { product_variants: [{ id: edited.id, weight: 999 }] },
        })

        await seedDemo()

        expect((await storeSpec("FICT-0808-03")).spec.min_quantity).toBe(20)
        expect(await tierPrices(getContainer(), variant.id)).toEqual([
          { min_quantity: 50, max_quantity: null, amount: 1.14 },
        ])
        expect(Number((await demoVariant("FICT-1512-04")).weight)).toBe(other.weight)
        expect(Number((await demoVariant("FICT-1915-06")).weight)).toBe(999)
      })

      const measures = async (sku: string) => {
        const { weight, length, width, height } = await demoVariant(sku)
        return [weight, length, width, height].map((v) => Math.round(Number(v) * 100) / 100)
      }

      it("grava a folha aberta, a espessura e o peso por unidade", async () => {
        await seedDemo()

        expect(await measures("FICT-0808-03")).toEqual([12, 20, 20, 0.04])
        expect(await measures("FICT-1512-04")).toEqual([27, 32, 28, 0.04])
        expect(await measures("FICT-1915-06")).toEqual([53, 42, 36, 0.05])
      })

      it("troca as medidas antigas, de caixa montada, por folha e espessura", async () => {
        await seedDemo()
        const old = await demoVariant("FICT-0808-03")
        await updateProductVariantsWorkflow(getContainer()).run({
          input: { product_variants: [{ id: old.id, weight: 20, length: 9, width: 9, height: 4 }] },
        })

        await seedDemo()

        expect(await measures("FICT-0808-03")).toEqual([12, 20, 20, 0.04])
      })

      it("continua recusando NODE_ENV=production", async () => {
        // Configuração válida de produção: a recusa tem de ser a do seed.
        await withProductionEnv(() =>
          expect(seedDemo()).rejects.toThrow("seed:demo recusado")
        )
        expect(await specsService().listAttributeValues({}, { take: null })).toHaveLength(0)
      })
    })
  },
})
