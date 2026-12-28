import { medusaIntegrationTestRunner, TestEventUtils } from "@medusajs/test-utils"
import { Modules, ProductStatus } from "@medusajs/framework/utils"
import { createProductsWorkflow } from "@medusajs/medusa/core-flows"
import { createStep, createWorkflow } from "@medusajs/framework/workflows-sdk"
import { loadStoreProfile } from "../../src/lib/store-profile"
import { WHOLESALE_MODULE } from "../../src/modules/wholesale"
import WholesaleModuleService from "../../src/modules/wholesale/service"
import {
  recalculateWholesalePricesWorkflow,
  WHOLESALE_PRICES_RECALCULATED,
} from "../../src/workflows/wholesale/recalculate-wholesale-prices"
import {
  cartUnitPrice,
  createPricedProducts,
  setupWholesaleFixture,
  tierPrices,
  TIERS,
  variantPrices,
} from "../helpers/wholesale"

jest.setTimeout(120_000)
const profile = loadStoreProfile(`${__dirname}/../../../../stores/yespack/profile.json`)

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let fixture: Awaited<ReturnType<typeof setupWholesaleFixture>>

    beforeEach(async () => {
      const container = getContainer()
      fixture = await setupWholesaleFixture(container, profile)
      await container
        .resolve<WholesaleModuleService>(WHOLESALE_MODULE)
        .createWholesaleTiers(TIERS)
    })

    const recalculate = (variant_ids?: string[]) =>
      recalculateWholesalePricesWorkflow(getContainer()).run({
        input: variant_ids ? { variant_ids } : {},
      })

    it("grava as faixas e o carrinho cobra o unitário da faixa", async () => {
      const { result } = await recalculate([fixture.variantId])
      expect(result).toEqual({ updated: 1 })
      expect(await tierPrices(getContainer(), fixture.variantId)).toEqual([
        { min_quantity: 50, max_quantity: 199, amount: 2.25 },
        { min_quantity: 200, max_quantity: null, amount: 2.05 },
      ])

      expect(await cartUnitPrice(api, fixture, 49)).toBe(2.5)
      expect(await cartUnitPrice(api, fixture, 50)).toBe(2.25)
      // O `max_quantity` do Medusa é inclusivo: 199 ainda está na faixa de 50.
      expect(await cartUnitPrice(api, fixture, 199)).toBe(2.25)
      expect(await cartUnitPrice(api, fixture, 200)).toBe(2.05)
    })

    it("é idempotente: rodar duas vezes deixa exatamente 2 preços de faixa", async () => {
      expect((await recalculate()).result).toEqual({ updated: 1 })
      expect((await recalculate()).result).toEqual({ updated: 0 })

      const { prices } = await variantPrices(getContainer(), fixture.variantId)
      expect(prices.filter((p: any) => p.min_quantity !== null)).toHaveLength(2)
      expect(prices).toHaveLength(3)
    })

    it("usa a sobrescrita da variante e não toca em preços de price list", async () => {
      const container = getContainer()
      await container
        .resolve<WholesaleModuleService>(WHOLESALE_MODULE)
        .createWholesaleOverrides([
          { variant_id: fixture.variantId, tier_min_quantity: 200, unit_amount: 1.9 },
        ])
      const { priceSetId } = await variantPrices(container, fixture.variantId)
      const pricing = container.resolve(Modules.PRICING)
      const [priceList] = await pricing.createPriceLists([
        {
          title: "[FICTÍCIO] Promoção",
          description: "[FICTÍCIO]",
          prices: [
            {
              currency_code: profile.currency,
              amount: 1.5,
              min_quantity: 100,
              price_set_id: priceSetId,
            },
          ],
        },
      ])

      await recalculate([fixture.variantId])
      await recalculate([fixture.variantId])

      expect(await tierPrices(container, fixture.variantId)).toEqual([
        { min_quantity: 50, max_quantity: 199, amount: 2.25 },
        { min_quantity: 200, max_quantity: null, amount: 1.9 },
      ])
      const listPrices = await pricing.listPrices({ price_list_id: [priceList.id] })
      expect(listPrices).toHaveLength(1)
      expect(Number(listPrices[0].amount)).toBe(1.5)
    })

    it("desfaz a troca das faixas quando o workflow falha depois", async () => {
      const container = getContainer()
      await recalculate([fixture.variantId])
      const before = await tierPrices(container, fixture.variantId)
      const wholesale = container.resolve<WholesaleModuleService>(WHOLESALE_MODULE)
      const [tier50] = await wholesale.listWholesaleTiers({ min_quantity: 50 })
      await wholesale.updateWholesaleTiers({ id: tier50.id, discount_percent: 20 })

      const failStep = createStep("falha-forcada-atacado", async () => {
        throw new Error("falha forçada")
      })
      const failingWorkflow = createWorkflow(
        "recalcular-atacado-e-falhar",
        function (input: { variant_ids: string[] }) {
          recalculateWholesalePricesWorkflow.runAsStep({ input })
          failStep()
        }
      )
      const { errors } = await failingWorkflow(container).run({
        input: { variant_ids: [fixture.variantId] },
        throwOnError: false,
      })

      expect(errors).toHaveLength(1)
      expect(await tierPrices(container, fixture.variantId)).toEqual(before)
      // A trava foi liberada: o recálculo seguinte aplica o novo desconto.
      expect((await recalculate([fixture.variantId])).result).toEqual({ updated: 1 })
      expect((await tierPrices(container, fixture.variantId))[0].amount).toBe(2)
    })

    it("alterar o preço base no admin recalcula as faixas uma vez só", async () => {
      const container = getContainer()
      await recalculate([fixture.variantId])

      const eventBus = container.resolve(Modules.EVENT_BUS)
      const runs: unknown[] = []
      eventBus.subscribe(WHOLESALE_PRICES_RECALCULATED, async (event: unknown) => {
        runs.push(event)
      })

      const subscribersDone = TestEventUtils.waitSubscribersExecution(
        "product-variant.updated",
        eventBus
      )
      const res = await api.post(
        `/admin/products/${fixture.productId}/variants/${fixture.variantId}`,
        { prices: [{ currency_code: profile.currency, amount: 3 }] },
        fixture.admin
      )
      expect(res.status).toBe(200)
      await subscribersDone
      // Dá tempo para um eventual segundo recálculo disparado pela gravação.
      await new Promise((resolve) => setTimeout(resolve, 1500))

      expect(runs).toHaveLength(1)
      expect(await tierPrices(container, fixture.variantId)).toEqual([
        { min_quantity: 50, max_quantity: 199, amount: 2.7 },
        { min_quantity: 200, max_quantity: null, amount: 2.46 },
      ])
      expect(await cartUnitPrice(api, fixture, 50)).toBe(2.7)
    })

    describe("variante nova e falhas", () => {
      const expectTierCart = async (variantId: string) => {
        const target = { ...fixture, variantId }
        expect(await cartUnitPrice(api, target, 49)).toBe(2.5)
        expect(await cartUnitPrice(api, target, 50)).toBe(2.25)
        expect(await cartUnitPrice(api, target, 200)).toBe(2.05)
      }

      it("variante criada com o produto, depois das faixas, já sai com as faixas", async () => {
        const [product] = await createPricedProducts(
          getContainer(),
          profile,
          fixture.salesChannelId,
          [2.5]
        )
        await expectTierCart(product.variants[0].id)
      })

      it("variante criada pelo admin, depois das faixas, já sai com as faixas", async () => {
        const container = getContainer()
        const eventBus = container.resolve(Modules.EVENT_BUS)
        const productCreated = TestEventUtils.waitSubscribersExecution(
          "product-variant.created",
          eventBus
        )
        const {
          result: [product],
        } = await createProductsWorkflow(container).run({
          input: {
            products: [
              {
                title: "[FICTÍCIO] Caixa com duas variantes",
                status: ProductStatus.PUBLISHED,
                options: [{ title: "Tamanho", values: ["P", "G"] }],
                sales_channels: [{ id: fixture.salesChannelId }],
                variants: [
                  {
                    title: "P",
                    manage_inventory: false,
                    options: { Tamanho: "P" },
                    prices: [{ currency_code: profile.currency, amount: 9 }],
                  },
                ],
              },
            ],
          },
        })
        await productCreated

        const variantCreated = TestEventUtils.waitSubscribersExecution(
          "product-variant.created",
          eventBus
        )
        const res = await api.post(
          `/admin/products/${product.id}/variants`,
          {
            title: "G",
            manage_inventory: false,
            options: { Tamanho: "G" },
            prices: [{ currency_code: profile.currency, amount: 2.5 }],
          },
          fixture.admin
        )
        expect(res.status).toBe(200)
        await variantCreated

        const variantG = res.data.product.variants.find((v: any) => v.title === "G")
        await expectTierCart(variantG.id)
      })

      it("uma falha passageira é repetida e as faixas voltam", async () => {
        const container = getContainer()
        await recalculate([fixture.variantId])
        const pricing = container.resolve(Modules.PRICING)
        const addPrices = jest
          .spyOn(pricing, "addPrices")
          .mockRejectedValueOnce(new Error("falha passageira"))

        try {
          const subscribersDone = TestEventUtils.waitSubscribersExecution(
            "product-variant.updated",
            container.resolve(Modules.EVENT_BUS)
          )
          await api.post(
            `/admin/products/${fixture.productId}/variants/${fixture.variantId}`,
            { prices: [{ currency_code: profile.currency, amount: 3 }] },
            fixture.admin
          )
          await subscribersDone

          expect(addPrices.mock.calls.length).toBeGreaterThanOrEqual(2)
          expect(await tierPrices(container, fixture.variantId)).toEqual([
            { min_quantity: 50, max_quantity: 199, amount: 2.7 },
            { min_quantity: 200, max_quantity: null, amount: 2.46 },
          ])
        } finally {
          addPrices.mockRestore()
        }
      })

      it("recálculos simultâneos de variantes diferentes terminam todos", async () => {
        const container = getContainer()
        const products = await createPricedProducts(
          container,
          profile,
          fixture.salesChannelId,
          [2.5, 2.5, 2.5, 2.5, 2.5]
        )
        const ids = products.map((product) => product.variants[0].id)
        const wholesale = container.resolve<WholesaleModuleService>(WHOLESALE_MODULE)
        const [tier50] = await wholesale.listWholesaleTiers({ min_quantity: 50 })
        await wholesale.updateWholesaleTiers({ id: tier50.id, discount_percent: 20 })

        const results = await Promise.all(ids.map((id) => recalculate([id])))

        expect(results.map((r) => r.result)).toEqual(ids.map(() => ({ updated: 1 })))
        for (const id of ids) {
          expect(await tierPrices(container, id)).toEqual([
            { min_quantity: 50, max_quantity: 199, amount: 2 },
            { min_quantity: 200, max_quantity: null, amount: 2.05 },
          ])
        }
      })
    })
  },
})
