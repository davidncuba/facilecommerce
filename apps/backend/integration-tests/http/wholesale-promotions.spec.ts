import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import { loadStoreProfile } from "../../src/lib/store-profile"
import { WHOLESALE_MODULE } from "../../src/modules/wholesale"
import WholesaleModuleService from "../../src/modules/wholesale/service"
import { recalculateWholesalePricesWorkflow } from "../../src/workflows/wholesale/recalculate-wholesale-prices"
import {
  createPricedProducts,
  setupWholesaleFixture,
  variantPrices,
} from "../helpers/wholesale"

jest.setTimeout(120_000)
const profile = loadStoreProfile(`${__dirname}/../../../../stores/yespack/profile.json`)

const COUPON = "FICTICIO10"

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let fixture: Awaited<ReturnType<typeof setupWholesaleFixture>>

    // Base 2.5 e faixa {50, null, 10%}: 2.25 a partir de 50 caixas.
    beforeEach(async () => {
      const container = getContainer()
      fixture = await setupWholesaleFixture(container, profile)
      await container
        .resolve<WholesaleModuleService>(WHOLESALE_MODULE)
        .createWholesaleTiers([
          { min_quantity: 50, max_quantity: null, discount_percent: 10 },
        ])
      await recalculateWholesalePricesWorkflow(container).run({
        input: { variant_ids: [fixture.variantId] },
      })
    })

    const post = (url: string, body: unknown) =>
      api.post(url, body, fixture.store).catch((e: any) => e.response)

    /** Price list de promoção (sale) sem quantidade mínima. */
    const createSale = async (amount: number) => {
      const container = getContainer()
      const { priceSetId } = await variantPrices(container, fixture.variantId)
      await container.resolve(Modules.PRICING).createPriceLists([
        {
          title: "[FICTÍCIO] Promoção",
          description: "[FICTÍCIO]",
          type: "sale",
          status: "active",
          prices: [
            { currency_code: profile.currency, amount, price_set_id: priceSetId },
          ],
        },
      ])
    }

    /** Cupom de 10% em todos os produtos. */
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
      const { cart } = (
        await post("/store/carts", { region_id: fixture.regionId })
      ).data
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
    const tierMarker = (cart: any) =>
      cart.items[0].metadata?.wholesale_tier_min_quantity

    it("promoção menor que o atacado: paga a promoção", async () => {
      await createSale(2.0)
      expect(unitPrice(await cartWith(100))).toBe(2.0)
      expect(unitPrice(await cartWith(10))).toBe(2.0)
    })

    it("atacado menor que a promoção: paga o atacado", async () => {
      await createSale(2.4)
      expect(unitPrice(await cartWith(100))).toBe(2.25)
      expect(unitPrice(await cartWith(10))).toBe(2.4)
    })

    it("o cupom não gera ajuste na linha em atacado", async () => {
      await createCoupon()
      const cart = await applyCoupon((await cartWith(100)).id)
      expect(unitPrice(cart)).toBe(2.25)
      expect(adjustments(cart)).toEqual([])
    })

    it("o cupom gera ajuste de 10% na linha fora do atacado", async () => {
      await createCoupon()
      const cart = await applyCoupon((await cartWith(10)).id)
      expect(unitPrice(cart)).toBe(2.5)
      expect(adjustments(cart)).toEqual([2.5])
    })

    it("marca só a linha em atacado com o mínimo da faixa", async () => {
      expect(tierMarker(await cartWith(100))).toBe(50)
      expect(tierMarker(await cartWith(10))).toBeUndefined()
    })

    it("a linha na promoção, mais barata que o atacado, não é marcada", async () => {
      await createSale(2.0)
      expect(tierMarker(await cartWith(100))).toBeUndefined()
    })

    it("acompanha a troca de faixa ao alterar a quantidade", async () => {
      await createCoupon()
      // Outra linha, fora do atacado, mantém o cupom no carrinho enquanto a
      // linha em atacado não gera ajuste.
      const [other] = await createPricedProducts(
        getContainer(),
        profile,
        fixture.salesChannelId,
        [3]
      )
      const start = await cartWith(10)
      await post(`/store/carts/${start.id}/line-items`, {
        variant_id: other.variants[0].id,
        quantity: 1,
      })
      let cart = await applyCoupon(start.id)
      const line = () =>
        cart.items.find((item: any) => item.variant_id === fixture.variantId)
      const lineAdjustments = () =>
        line().adjustments.map((a: any) => Number(a.amount))
      expect(lineAdjustments()).toEqual([2.5])

      const update = async (quantity: number) => {
        const res = await post(
          `/store/carts/${cart.id}/line-items/${line().id}`,
          { quantity }
        )
        expect(res.status).toBe(200)
        cart = res.data.cart
      }

      await update(100)
      expect(Number(line().unit_price)).toBe(2.25)
      expect(line().metadata.wholesale_tier_min_quantity).toBe(50)
      expect(lineAdjustments()).toEqual([])

      await update(20)
      expect(Number(line().unit_price)).toBe(2.5)
      expect(line().metadata?.wholesale_tier_min_quantity).toBeUndefined()
      expect(lineAdjustments()).toEqual([5])
    })

    it("um cupom que só alcança linhas em atacado não fica no carrinho", async () => {
      await createCoupon()
      const cart = await applyCoupon((await cartWith(100)).id)
      expect(cart.promotions).toEqual([])
    })

    it("marca ao somar caixas que entram na faixa e preserva a metadata", async () => {
      const { cart } = (
        await post("/store/carts", { region_id: fixture.regionId })
      ).data
      const item = { variant_id: fixture.variantId, metadata: { arte: "[FICTÍCIO] A" } }
      await post(`/store/carts/${cart.id}/line-items`, { ...item, quantity: 30 })
      const res = await post(`/store/carts/${cart.id}/line-items`, {
        ...item,
        quantity: 30,
      })
      expect(res.data.cart.items).toHaveLength(1)
      expect(res.data.cart.items[0].metadata).toEqual({
        arte: "[FICTÍCIO] A",
        wholesale_tier_min_quantity: 50,
      })
    })

    it("marca a linha criada junto com o carrinho", async () => {
      const res = await post("/store/carts", {
        region_id: fixture.regionId,
        items: [{ variant_id: fixture.variantId, quantity: 100 }],
      })
      expect(res.status).toBe(200)
      expect(tierMarker(res.data.cart)).toBe(50)
    })
  },
})
