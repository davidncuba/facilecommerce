import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { seedStore } from "../../src/lib/seed/seed-store"
import { seedDemoCatalog } from "../../src/lib/seed/seed-demo-catalog"
import { loadStoreProfile } from "../../src/lib/store-profile"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

jest.setTimeout(120_000)
const profile = loadStoreProfile(`${__dirname}/../../../../stores/yespack/profile.json`)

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
        fields: ["sku", "prices.amount", "prices.currency_code"],
      })
      const bySku = Object.fromEntries(
        variants.map((v: any) => [v.sku, v.prices.map((p: any) => [p.currency_code, Number(p.amount)])])
      )
      expect(bySku).toEqual({
        "FICT-0808-03": [["brl", 1.2]],
        "FICT-1512-04": [["brl", 2.5]],
        "FICT-1915-06": [["brl", 3.9]],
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
  },
})
