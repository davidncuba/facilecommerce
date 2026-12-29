import path from "path"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import type { MedusaContainer } from "@medusajs/framework/types"
import { loadStoreProfile } from "../../src/lib/store-profile"
import { WHOLESALE_MODULE } from "../../src/modules/wholesale"
import WholesaleModuleService from "../../src/modules/wholesale/service"
import {
  setupWholesaleFixture,
  tierPrices,
  TIERS,
  variantPrices,
} from "../helpers/wholesale"

// Perfil com `features.wholesale: false` nesta suíte. O jest dá a cada arquivo
// de teste a sua cópia de `process.env`, e o runner do Medusa lê o
// medusa-config (e o código lê o perfil a cada chamada) depois desta linha.
const offPath = path.resolve(__dirname, "../fixtures/profile-wholesale-off.json")
const onPath = path.resolve(__dirname, "../../../../stores/yespack/profile.json")
process.env.STORE_PROFILE_PATH = offPath

jest.setTimeout(120_000)
const profile = loadStoreProfile(offPath)
const COUPON = "FICTICIO10"

/** Troca o perfil lido pelo código, como um novo deploy com outro profile.json. */
const useProfile = (file: string) => {
  process.env.STORE_PROFILE_PATH = file
}

/**
 * A subida do app chama o `onApplicationStart` de cada módulo carregado. O
 * runner sobe o app uma vez por arquivo, antes dos dados do teste, então o
 * teste chama o mesmo gancho que o Medusa chama na subida.
 */
const boot = (container: MedusaContainer) =>
  container.resolve<WholesaleModuleService>(WHOLESALE_MODULE).__hooks!.onApplicationStart!()

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let fixture: Awaited<ReturnType<typeof setupWholesaleFixture>>

    beforeEach(async () => {
      useProfile(offPath)
      fixture = await setupWholesaleFixture(getContainer(), profile)
    })
    afterEach(() => useProfile(offPath))

    const post = (url: string, body: unknown) =>
      api.post(url, body, fixture.store).catch((e: any) => e.response)

    const createCoupon = () =>
      getContainer()
        .resolve(Modules.PROMOTION)
        .createPromotions([
          {
            code: COUPON,
            type: "standard",
            status: "active",
            is_automatic: false,
            application_method: {
              type: "percentage",
              target_type: "items",
              allocation: "across",
              value: 10,
              currency_code: profile.currency,
            },
          },
        ])

    const cartWith = async (quantity: number) => {
      const { cart } = (await post("/store/carts", { region_id: fixture.regionId })).data
      const res = await post(`/store/carts/${cart.id}/line-items`, {
        variant_id: fixture.variantId,
        quantity,
      })
      expect(res.status).toBe(200)
      return res.data.cart
    }

    const applyCoupon = async (cartId: string) => {
      const res = await post(`/store/carts/${cartId}/promotions`, {
        promo_codes: [COUPON],
      })
      expect(res.status).toBe(200)
      return res.data.cart
    }

    const unitPrice = (cart: any) => Number(cart.items[0].unit_price)
    const adjustments = (cart: any) =>
      (cart.items[0].adjustments ?? []).map((a: any) => Number(a.amount))
    const tierMarker = (cart: any) => cart.items[0].metadata?.wholesale_tier_min_quantity

    it("subir com o atacado desligado apaga as faixas gravadas; religado, elas voltam", async () => {
      const container = getContainer()
      await createCoupon()

      // Atacado ligado: o admin grava as faixas e o recálculo cria os preços.
      useProfile(onPath)
      const saved = await api.post("/admin/wholesale/tiers", { tiers: TIERS }, fixture.admin)
      expect(saved.status).toBe(200)
      expect(await tierPrices(container, fixture.variantId)).toHaveLength(2)
      const onCart = await cartWith(100)
      expect(unitPrice(onCart)).toBe(2.25)
      expect(tierMarker(onCart)).toBe(50)

      // Novo deploy com o atacado desligado.
      useProfile(offPath)
      await boot(container)

      expect(await tierPrices(container, fixture.variantId)).toEqual([])
      const { prices } = await variantPrices(container, fixture.variantId)
      expect(prices.map((p: any) => Number(p.amount))).toEqual([2.5])
      const offCart = await applyCoupon((await cartWith(100)).id)
      expect(unitPrice(offCart)).toBe(2.5)
      expect(tierMarker(offCart)).toBeUndefined()
      expect(adjustments(offCart)).toEqual([25])

      // Subir de novo, idempotente: nada muda.
      await boot(container)
      expect(await tierPrices(container, fixture.variantId)).toEqual([])

      // Novo deploy com o atacado religado: as faixas guardadas voltam.
      useProfile(onPath)
      await boot(container)
      expect(await tierPrices(container, fixture.variantId)).toEqual([
        { min_quantity: 50, max_quantity: 199, amount: 2.25 },
        { min_quantity: 200, max_quantity: null, amount: 2.05 },
      ])
      expect(unitPrice(await cartWith(100))).toBe(2.25)
    })

    it("atacado desligado: linha num preço de faixa que sobrou não é marcada e aceita cupom", async () => {
      const container = getContainer()
      await createCoupon()
      // Preço de faixa que ainda não foi apagado (antes do recálculo da subida).
      const { priceSetId } = await variantPrices(container, fixture.variantId)
      await container.resolve(Modules.PRICING).addPrices({
        priceSetId,
        prices: [{ currency_code: profile.currency, amount: 2, min_quantity: 50 }],
      })

      const cart = await applyCoupon((await cartWith(100)).id)
      expect(tierMarker(cart)).toBeUndefined()
      expect(adjustments(cart)).toEqual([unitPrice(cart) * 100 * 0.1])
    })

    it("uma falha do recálculo na subida é registrada e não derruba a subida", async () => {
      const container = getContainer()
      const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
      const error = jest.spyOn(logger, "error").mockImplementation(() => undefined)
      const warn = jest.spyOn(logger, "warn").mockImplementation(() => undefined)
      const listPrices = jest
        .spyOn(container.resolve(Modules.PRICING), "listPrices")
        .mockRejectedValue(new Error("banco fora do ar"))
      try {
        await expect(boot(container)).resolves.toBeUndefined()
        expect(listPrices.mock.calls.length).toBeGreaterThanOrEqual(2)
        expect(error).toHaveBeenCalledWith(
          expect.stringContaining("Falha ao recalcular as faixas de atacado na subida")
        )
      } finally {
        listPrices.mockRestore()
        error.mockRestore()
        warn.mockRestore()
      }
    })

    it("atacado desligado: o admin recusa com 409 e a loja recebe listas vazias", async () => {
      const container = getContainer()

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
        const res = await api.post(url, body, fixture.admin).catch((e: any) => e.response)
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

    it("atacado desligado: as faixas padrão vêm vazias, mesmo com faixas salvas", async () => {
      useProfile(onPath)
      const saved = await api.post("/admin/wholesale/tiers", { tiers: TIERS }, fixture.admin)
      expect(saved.status).toBe(200)

      useProfile(offPath)
      const res = await api.get("/store/wholesale/tiers", fixture.store)
      expect(res.status).toBe(200)
      expect(res.data).toEqual({ tiers: [] })
    })
  },
})
