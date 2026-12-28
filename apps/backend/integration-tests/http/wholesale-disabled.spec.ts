import path from "path"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import { loadStoreProfile } from "../../src/lib/store-profile"
import { WHOLESALE_MODULE } from "../../src/modules/wholesale"
import WholesaleModuleService from "../../src/modules/wholesale/service"
import { recalculateWholesalePricesWorkflow } from "../../src/workflows/wholesale/recalculate-wholesale-prices"
import {
  cartUnitPrice,
  setupWholesaleFixture,
  tierPrices,
  TIERS,
  variantPrices,
} from "../helpers/wholesale"

// Perfil com `features.wholesale: false` só nesta suíte. O jest dá a cada
// arquivo de teste a sua cópia de `process.env`, e o runner do Medusa lê o
// medusa-config (e o workflow lê o perfil) depois desta linha.
const profilePath = path.resolve(__dirname, "../fixtures/profile-wholesale-off.json")
process.env.STORE_PROFILE_PATH = profilePath

jest.setTimeout(120_000)
const profile = loadStoreProfile(profilePath)

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    it("atacado desligado depois de ligado: apaga as faixas e o carrinho paga a base", async () => {
      expect(profile.features.wholesale).toBe(false)
      const container = getContainer()
      const fixture = await setupWholesaleFixture(container, profile)
      await container
        .resolve<WholesaleModuleService>(WHOLESALE_MODULE)
        .createWholesaleTiers(TIERS)

      // Faixas gravadas enquanto o atacado estava ligado.
      const { priceSetId } = await variantPrices(container, fixture.variantId)
      await container.resolve(Modules.PRICING).addPrices({
        priceSetId,
        prices: [
          { currency_code: profile.currency, amount: 2.25, min_quantity: 50, max_quantity: 199 },
          { currency_code: profile.currency, amount: 2.05, min_quantity: 200 },
        ],
      })
      expect(await tierPrices(container, fixture.variantId)).toHaveLength(2)

      const { result } = await recalculateWholesalePricesWorkflow(container).run({
        input: {},
      })

      expect(result).toEqual({ updated: 1 })
      expect(await tierPrices(container, fixture.variantId)).toEqual([])
      const { prices } = await variantPrices(container, fixture.variantId)
      expect(prices.map((p: any) => Number(p.amount))).toEqual([2.5])
      expect(await cartUnitPrice(api, fixture, 100)).toBe(2.5)
    })

    it("atacado desligado: o admin recusa com 409 e a loja recebe listas vazias", async () => {
      const container = getContainer()
      const fixture = await setupWholesaleFixture(container, profile)

      const posts: [string, unknown][] = [
        ["/admin/wholesale/tiers", { tiers: TIERS }],
        [
          `/admin/wholesale/overrides/${fixture.variantId}`,
          { overrides: [{ tier_min_quantity: 50, unit_amount: 2 }] },
        ],
        [
          `/admin/products/${fixture.productId}/wholesale/apply-to-all`,
          { from_variant_id: fixture.variantId },
        ],
      ]
      for (const [url, body] of posts) {
        const res = await api
          .post(url, body, fixture.admin)
          .catch((e: any) => e.response)
        expect(res.status).toBe(409)
        expect(res.data.message).toBe("Atacado desligado para esta loja.")
      }

      // Mesmo com um preço de faixa gravado, a loja não o mostra.
      const { priceSetId } = await variantPrices(container, fixture.variantId)
      await container.resolve(Modules.PRICING).addPrices({
        priceSetId,
        prices: [{ currency_code: profile.currency, amount: 2, min_quantity: 50 }],
      })
      const { data } = await api.get(
        `/store/wholesale/variants?ids=${fixture.variantId}`,
        fixture.store
      )
      expect(data).toEqual({
        variants: [{ variant_id: fixture.variantId, tiers: [] }],
      })
      expect((await api.get("/admin/wholesale/tiers", fixture.admin)).data.enabled).toBe(
        false
      )
    })
  },
})
