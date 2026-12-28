import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { seedStore } from "../../src/lib/seed/seed-store"
import { seedDemoCatalog } from "../../src/lib/seed/seed-demo-catalog"
import { loadStoreProfile } from "../../src/lib/store-profile"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

jest.setTimeout(120_000)
const profile = loadStoreProfile(`${__dirname}/../../../../stores/yespack/profile.json`)

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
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
    })
    it("catálogo fictício é idempotente e marcado", async () => {
      const container = getContainer()
      await seedStore(container, profile)
      expect(await seedDemoCatalog(container, profile)).toEqual({ created: 3, skipped: 0 })
      expect(await seedDemoCatalog(container, profile)).toEqual({ created: 0, skipped: 3 })
      const query = container.resolve(ContainerRegistrationKeys.QUERY)
      const { data: products } = await query.graph({ entity: "product", fields: ["title"] })
      expect(products.every((p: any) => p.title.startsWith("[FICTÍCIO]"))).toBe(true)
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
