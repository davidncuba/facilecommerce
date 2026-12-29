import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules, ProductStatus } from "@medusajs/framework/utils"
import {
  createProductsWorkflow,
  deleteProductVariantsWorkflow,
} from "@medusajs/medusa/core-flows"
import { loadStoreProfile } from "../../src/lib/store-profile"
import { WHOLESALE_MODULE } from "../../src/modules/wholesale"
import WholesaleModuleService from "../../src/modules/wholesale/service"
import {
  cartUnitPrice,
  createPricedProducts,
  setupWholesaleFixture,
  tierPrices,
  TIERS,
} from "../helpers/wholesale"

jest.setTimeout(120_000)
const profile = loadStoreProfile(`${__dirname}/../../../../stores/yespack/profile.json`)

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let fixture: Awaited<ReturnType<typeof setupWholesaleFixture>>

    beforeEach(async () => {
      fixture = await setupWholesaleFixture(getContainer(), profile)
    })

    const service = () =>
      getContainer().resolve<WholesaleModuleService>(WHOLESALE_MODULE)

    const get = (url: string) => api.get(url, fixture.admin)
    const post = (url: string, body: unknown) =>
      api.post(url, body, fixture.admin).catch((e: any) => e.response)

    const saveTiers = (tiers: unknown = TIERS) =>
      post("/admin/wholesale/tiers", { tiers })
    const saveOverrides = (variantId: string, overrides: unknown) =>
      post(`/admin/wholesale/overrides/${variantId}`, { overrides })
    const listOverrides = async (query = "") =>
      (await get(`/admin/wholesale/overrides${query}`)).data.overrides

    /** Produto com duas variantes (P: 2.5, G: 3), depois do recálculo delas. */
    const createTwoVariants = async () => {
      const {
        result: [product],
      } = await createProductsWorkflow(getContainer()).run({
        input: {
          products: [
            {
              title: "[FICTÍCIO] Caixa duas variantes",
              status: ProductStatus.PUBLISHED,
              options: [{ title: "Tamanho", values: ["P", "G"] }],
              sales_channels: [{ id: fixture.salesChannelId }],
              variants: (["P", "G"] as const).map((size) => ({
                title: size,
                manage_inventory: false,
                options: { Tamanho: size },
                prices: [
                  { currency_code: profile.currency, amount: size === "P" ? 2.5 : 3 },
                ],
              })),
            },
          ],
        },
      })
      const byTitle = (title: string) =>
        product.variants.find((v: any) => v.title === title)!.id as string
      return { productId: product.id, p: byTitle("P"), g: byTitle("G") }
    }

    describe("faixas", () => {
      it("salva, devolve ordenadas e recalcula todas as variantes", async () => {
        const res = await saveTiers([...TIERS].reverse())
        expect(res.status).toBe(200)

        const { data } = await get("/admin/wholesale/tiers")
        expect(data).toEqual({
          enabled: true,
          currency_code: profile.currency,
          tiers: TIERS,
        })
        expect(res.data).toEqual(data)
        expect(await cartUnitPrice(api, fixture, 200)).toBe(2.05)
      })

      it("substitui as anteriores, e lista vazia apaga os preços de faixa", async () => {
        await saveTiers()
        const res = await saveTiers([
          { min_quantity: 100, max_quantity: null, discount_percent: 16 },
        ])
        expect(res.data.tiers).toHaveLength(1)
        expect(await service().listWholesaleTiers()).toHaveLength(1)

        expect((await saveTiers([])).status).toBe(200)
        expect(await tierPrices(getContainer(), fixture.variantId)).toEqual([])
      })

      it("recusa sobreposição com 400 sem gravar", async () => {
        const res = await saveTiers([
          { min_quantity: 50, max_quantity: 200, discount_percent: 10 },
          { min_quantity: 200, max_quantity: null, discount_percent: 18 },
        ])
        expect(res.status).toBe(400)
        expect(res.data.message).toContain("se sobrepõe")
        expect(await service().listWholesaleTiers()).toHaveLength(0)
      })

      it("falha no recálculo devolve erro e mantém faixas e preços anteriores", async () => {
        await saveTiers()
        const before = await tierPrices(getContainer(), fixture.variantId)
        const pricing = getContainer().resolve(Modules.PRICING)
        const addPrices = jest
          .spyOn(pricing, "addPrices")
          .mockRejectedValueOnce(new Error("falha forçada"))
        try {
          const res = await saveTiers([
            { min_quantity: 100, max_quantity: null, discount_percent: 16 },
          ])
          expect(res.status).toBe(500)
        } finally {
          addPrices.mockRestore()
        }
        expect((await get("/admin/wholesale/tiers")).data.tiers).toEqual(TIERS)
        expect(await tierPrices(getContainer(), fixture.variantId)).toEqual(before)
        // A trava foi liberada.
        expect((await saveTiers()).status).toBe(200)
      })
    })

    describe("sobrescritas", () => {
      beforeEach(async () => {
        await saveTiers()
      })

      it("salva, recalcula a variante e apaga com null", async () => {
        const res = await saveOverrides(fixture.variantId, [
          { tier_min_quantity: 200, unit_amount: 1.9 },
        ])
        expect(res.status).toBe(200)
        const expected = {
          variant_id: fixture.variantId,
          overrides: [
            {
              tier_min_quantity: 200,
              unit_amount: 1.9,
              orphaned: false,
              ineffective: false,
            },
          ],
          tier_prices: [
            { min_quantity: 50, max_quantity: 199, amount: 2.25 },
            { min_quantity: 200, max_quantity: null, amount: 1.9 },
          ],
        }
        expect(res.data).toEqual(expected)
        expect(
          (await get(`/admin/wholesale/overrides/${fixture.variantId}`)).data
        ).toEqual(expected)
        expect(await cartUnitPrice(api, fixture, 200)).toBe(1.9)

        // Faixa não enviada é mantida.
        await saveOverrides(fixture.variantId, [
          { tier_min_quantity: 50, unit_amount: 2.2 },
        ])
        const cleared = await saveOverrides(fixture.variantId, [
          { tier_min_quantity: 200, unit_amount: null },
        ])
        expect(cleared.data.overrides.map((o: any) => o.tier_min_quantity)).toEqual([50])
        expect(await cartUnitPrice(api, fixture, 200)).toBe(2.05)
        expect(await cartUnitPrice(api, fixture, 50)).toBe(2.2)
      })

      it("sobrescrita >= base é aceita e marcada como sem efeito", async () => {
        const res = await saveOverrides(fixture.variantId, [
          { tier_min_quantity: 200, unit_amount: 2.5 },
        ])
        expect(res.status).toBe(200)
        expect(res.data.overrides[0]).toMatchObject({ ineffective: true })
        expect(res.data.tier_prices).toEqual([
          { min_quantity: 50, max_quantity: 199, amount: 2.25 },
        ])
      })

      it.each([
        ["zero", [{ tier_min_quantity: 200, unit_amount: 0 }]],
        ["negativo", [{ tier_min_quantity: 200, unit_amount: -1 }]],
        ["3 casas", [{ tier_min_quantity: 200, unit_amount: 1.999 }]],
        ["faixa inexistente", [{ tier_min_quantity: 201, unit_amount: 1.9 }]],
        [
          "faixa repetida",
          [
            { tier_min_quantity: 200, unit_amount: 1.9 },
            { tier_min_quantity: 200, unit_amount: 1.8 },
          ],
        ],
      ])("recusa %s com 400", async (_, overrides) => {
        const res = await saveOverrides(fixture.variantId, overrides)
        expect(res.status).toBe(400)
        expect(await service().listWholesaleOverrides()).toHaveLength(0)
      })

      it("variante inexistente é 404", async () => {
        const res = await saveOverrides("variant_nao_existe", [
          { tier_min_quantity: 200, unit_amount: 1.9 },
        ])
        expect(res.status).toBe(404)
      })

      it("falha no recálculo mantém as sobrescritas anteriores", async () => {
        await saveOverrides(fixture.variantId, [
          { tier_min_quantity: 200, unit_amount: 1.9 },
        ])
        const pricing = getContainer().resolve(Modules.PRICING)
        const addPrices = jest
          .spyOn(pricing, "addPrices")
          .mockRejectedValueOnce(new Error("falha forçada"))
        try {
          const res = await saveOverrides(fixture.variantId, [
            { tier_min_quantity: 200, unit_amount: 1.8 },
          ])
          expect(res.status).toBe(500)
        } finally {
          addPrices.mockRestore()
        }
        const [override] = await listOverrides()
        expect(override.unit_amount).toBe(1.9)
        expect(await cartUnitPrice(api, fixture, 200)).toBe(1.9)
      })

      it("faixas trocadas: a sobrescrita fica órfã e fora do preço", async () => {
        await saveOverrides(fixture.variantId, [
          { tier_min_quantity: 200, unit_amount: 1.9 },
        ])
        await saveTiers([
          { min_quantity: 100, max_quantity: null, discount_percent: 16 },
        ])

        expect(await listOverrides("?orphaned=true")).toEqual([
          {
            variant_id: fixture.variantId,
            variant_title: "P",
            product_id: fixture.productId,
            product_title: expect.stringContaining("[FICTÍCIO]"),
            tier_min_quantity: 200,
            unit_amount: 1.9,
            orphaned: true,
          },
        ])
        expect(await listOverrides("?orphaned=false")).toEqual([])
        expect(await listOverrides()).toHaveLength(1)
        expect(await cartUnitPrice(api, fixture, 200)).toBe(2.1)

        // A órfã pode ser apagada.
        const res = await saveOverrides(fixture.variantId, [
          { tier_min_quantity: 200, unit_amount: null },
        ])
        expect(res.status).toBe(200)
        expect(await listOverrides()).toEqual([])
      })

      it("variante excluída: não é listada e a sobrescrita é apagada no próximo salvar", async () => {
        const [product] = await createPricedProducts(
          getContainer(),
          profile,
          fixture.salesChannelId,
          [2.5]
        )
        const ghost = product.variants[0].id
        await saveOverrides(ghost, [{ tier_min_quantity: 200, unit_amount: 1.9 }])
        await deleteProductVariantsWorkflow(getContainer()).run({
          input: { ids: [ghost] },
        })

        expect(await listOverrides()).toEqual([])
        expect((await saveTiers()).status).toBe(200)
        expect(await service().listWholesaleOverrides()).toHaveLength(0)
      })
    })

    describe("aplicar a todas", () => {
      beforeEach(async () => {
        await saveTiers()
      })

      it("copia as sobrescritas para as outras variantes e recalcula", async () => {
        const { productId, p, g } = await createTwoVariants()
        await saveOverrides(p, [{ tier_min_quantity: 200, unit_amount: 1.9 }])
        await saveOverrides(g, [{ tier_min_quantity: 50, unit_amount: 2.6 }])

        const res = await post(`/admin/products/${productId}/wholesale/apply-to-all`, {
          from_variant_id: p,
        })

        expect(res.status).toBe(200)
        expect(res.data).toEqual({ variant_ids: [g] })
        const target = (await get(`/admin/wholesale/overrides/${g}`)).data
        expect(target.overrides.map((o: any) => [o.tier_min_quantity, o.unit_amount]))
          .toEqual([[200, 1.9]])
        expect(await cartUnitPrice(api, { ...fixture, variantId: g }, 200)).toBe(1.9)
        expect(await cartUnitPrice(api, { ...fixture, variantId: g }, 50)).toBe(2.7)
      })

      it("variante de outro produto é 400", async () => {
        const { productId } = await createTwoVariants()
        const res = await post(`/admin/products/${productId}/wholesale/apply-to-all`, {
          from_variant_id: fixture.variantId,
        })
        expect(res.status).toBe(400)
      })
    })

    describe("faixas padrão na loja", () => {
      it("devolve as faixas salvas na ordem do mínimo", async () => {
        await saveTiers([...TIERS].reverse())
        const res = await api.get("/store/wholesale/tiers", fixture.store)
        expect(res.status).toBe(200)
        expect(res.data).toEqual({ tiers: TIERS })
      })

      it("sem a publishable key é 400", async () => {
        const res = await api
          .get("/store/wholesale/tiers")
          .catch((e: any) => e.response)
        expect(res.status).toBe(400)
      })
    })

    describe("loja", () => {
      const storeGet = (ids: string, headers: unknown = fixture.store) =>
        api
          .get(`/store/wholesale/variants?ids=${ids}`, headers as any)
          .catch((e: any) => e.response)

      it("devolve as faixas das variantes visíveis", async () => {
        await saveTiers()
        const res = await storeGet(fixture.variantId)
        expect(res.status).toBe(200)
        expect(res.data).toEqual({
          variants: [
            {
              variant_id: fixture.variantId,
              tiers: [
                { min_quantity: 50, max_quantity: 199, amount: 2.25 },
                { min_quantity: 200, max_quantity: null, amount: 2.05 },
              ],
            },
          ],
        })
      })

      it("omite rascunho, outro canal e variante inexistente", async () => {
        await saveTiers()
        const container = getContainer()
        const [other] = await container
          .resolve(Modules.SALES_CHANNEL)
          .createSalesChannels([{ name: "[FICTÍCIO] Outro canal" }])
        const [elsewhere] = await createPricedProducts(container, profile, other.id, [2.5])
        const {
          result: [draft],
        } = await createProductsWorkflow(container).run({
          input: {
            products: [
              {
                title: "[FICTÍCIO] Rascunho",
                status: ProductStatus.DRAFT,
                options: [{ title: "Tamanho", values: ["P"] }],
                sales_channels: [{ id: fixture.salesChannelId }],
                variants: [
                  {
                    title: "P",
                    manage_inventory: false,
                    options: { Tamanho: "P" },
                    prices: [{ currency_code: profile.currency, amount: 2.5 }],
                  },
                ],
              },
            ],
          },
        })

        const res = await storeGet(
          [
            fixture.variantId,
            elsewhere.variants[0].id,
            draft.variants[0].id,
            "variant_nao_existe",
          ].join(",")
        )
        expect(res.data.variants.map((v: any) => v.variant_id)).toEqual([
          fixture.variantId,
        ])
      })

      it("exige ids e limita a 100", async () => {
        expect((await storeGet("")).status).toBe(400)
        const many = Array.from({ length: 101 }, (_, i) => `variant_${i}`)
        expect((await storeGet(many.join(","))).status).toBe(400)
        expect((await storeGet(many.slice(1).join(","))).status).toBe(200)
      })
    })
  },
})
