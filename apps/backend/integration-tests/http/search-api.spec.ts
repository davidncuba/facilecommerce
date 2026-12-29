import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { generateJwtToken, Modules, ProductStatus } from "@medusajs/framework/utils"
import {
  createProductCategoriesWorkflow,
  createProductsWorkflow,
  createSalesChannelsWorkflow,
} from "@medusajs/medusa/core-flows"
import reindexProducts from "../../src/jobs/reindex-products"
import { seedStore } from "../../src/lib/seed/seed-store"
import { loadStoreProfile } from "../../src/lib/store-profile"

jest.setTimeout(120_000)
const profile = loadStoreProfile(`${__dirname}/../../../../stores/yespack/profile.json`)

const OVO = "Caixa para Ovo de Colher"
const BRIGADEIRO = "Caixa Brigadeiro 4 doces"

/** O índice é preenchido pelos eventos de produto, fora da requisição. */
async function eventually<T>(read: () => Promise<T>, check: (value: T) => void) {
  const deadline = Date.now() + 10_000
  for (;;) {
    const value = await read()
    try {
      check(value)
      return
    } catch (error) {
      if (Date.now() > deadline) {
        throw error
      }
      await new Promise((resolve) => setTimeout(resolve, 250))
    }
  }
}

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    describe("busca em português", () => {
      let store: { headers: Record<string, string> }

      beforeEach(async () => {
        const container = getContainer()
        const seeded = await seedStore(container, profile)
        store = { headers: { "x-publishable-api-key": seeded.publishableKey } }
        // A semeadura da subida corre em paralelo com o teste e pode falhar; um
        // reindex deixa uma versão ativa antes de os eventos de produto chegarem.
        await container.resolve(Modules.SEARCH).reindex({ index: "product" })

        await createProductsWorkflow(container).run({
          input: {
            products: [OVO, BRIGADEIRO].map((title) => ({
              title,
              status: ProductStatus.PUBLISHED,
              options: [{ title: "Tamanho", values: ["Único"] }],
              sales_channels: [{ id: seeded.salesChannelId }],
              variants: [{ title: "Único", options: { Tamanho: "Único" }, prices: [] }],
            })),
          },
        })
      })

      // Só texto completo, salvo quando `typo` liga a tolerância a erro: com ela o
      // provider também aceita semelhança de trigramas, que acharia tudo sozinha.
      const titles = async (q: string, typo = false): Promise<string[]> => {
        const res = await api.post(
          "/store/search",
          {
            entity: "product",
            filters: { q },
            ...(typo ? { search_options: { typo_tolerance: true } } : {}),
          },
          store
        )
        return res.data.results[0].hits
          .map((hit: { document: { title: string } }) => hit.document.title)
          .sort()
      }

      it("acha por plural, frase, stopword, acento e erro de digitação", async () => {
        await eventually(() => titles("caixas"), (found) =>
          expect(found).toEqual([BRIGADEIRO, OVO].sort())
        )
        expect(await titles("ovo de colher")).toEqual([OVO])
        // "de" é stopword em português; em inglês entraria na consulta e falharia.
        expect(await titles("caixa de brigadeiro")).toEqual([BRIGADEIRO])
        // O unaccent da configuração casa "colhér" com "Colher".
        expect(await titles("colhér")).toEqual([OVO])
        expect(await titles("brigadero")).toEqual([])
        expect(await titles("brigadero", true)).toEqual([BRIGADEIRO])
      })
    })
    describe("categoria", () => {
      let store: { headers: Record<string, string> }
      let categories: Record<string, string>

      beforeEach(async () => {
        const container = getContainer()
        const seeded = await seedStore(container, profile)
        store = { headers: { "x-publishable-api-key": seeded.publishableKey } }
        await container.resolve(Modules.SEARCH).reindex({ index: "product" })

        const create = async (name: string, handle: string, parentId?: string) => {
          const {
            result: [category],
          } = await createProductCategoriesWorkflow(container).run({
            input: {
              product_categories: [
                {
                  name,
                  handle,
                  is_active: true,
                  ...(parentId ? { parent_category_id: parentId } : {}),
                },
              ],
            },
          })
          return category.id
        }
        const presente = await create("Presente", "presente-teste")
        const docinhos = await create("Docinhos", "docinhos-teste")
        categories = {
          ovo: await create("Ovo de Colher", "ovo-de-colher-teste"),
          kraftPresente: await create("Kraft", "kraft-presente-teste", presente),
          kraftDocinhos: await create("Kraft", "kraft-docinhos-teste", docinhos),
        }

        await createProductsWorkflow(container).run({
          input: {
            products: [
              ["Caixa Páscoa", "Para doces de festa.", categories.ovo],
              ["Caixa Presente", "Para presentear.", categories.kraftPresente],
              ["Caixa Docinhos", "Para docinhos.", categories.kraftDocinhos],
            ].map(([title, description, categoryId]) => ({
              title,
              description,
              status: ProductStatus.PUBLISHED,
              category_ids: [categoryId],
              options: [{ title: "Tamanho", values: ["Único"] }],
              sales_channels: [{ id: seeded.salesChannelId }],
              variants: [{ title: "Único", options: { Tamanho: "Único" }, prices: [] }],
            })),
          },
        })
      })

      const search = async (filters: Record<string, unknown>, facets?: string[]) =>
        (
          await api.post(
            "/store/search",
            {
              entity: "product",
              filters,
              ...(facets ? { search_options: { facets } } : {}),
            },
            store
          )
        ).data.results[0]
      const titles = async (filters: Record<string, unknown>) =>
        (await search(filters)).hits
          .map((hit: { document: { title: string } }) => hit.document.title)
          .sort()

      // O título e a descrição não têm o termo: só o nome da categoria casa.
      it("acha pelo nome da categoria, em português", async () => {
        await eventually(
          () => titles({ q: "ovo de colher" }),
          (found) => expect(found).toEqual(["Caixa Páscoa"])
        )
        // Texto completo: unaccent e radical (colheres -> colh) da configuração.
        expect(await titles({ q: "Ovo de colhér" })).toEqual(["Caixa Páscoa"])
        expect(await titles({ q: "ovo de colheres" })).toEqual(["Caixa Páscoa"])
        // O radical português do Postgres não reduz "ovos" a "ovo"; a loja manda
        // a tolerância a erro com toda busca, e ela acha pela semelhança.
        const typo = await api.post(
          "/store/search",
          {
            entity: "product",
            filters: { q: "ovos de colher" },
            search_options: { typo_tolerance: true },
          },
          store
        )
        expect(
          typo.data.results[0].hits.map((hit: { document: { title: string } }) => hit.document.title)
        ).toEqual(["Caixa Páscoa"])
      })

      it("filtra e conta pelo id: categorias de mesmo nome não se misturam", async () => {
        await eventually(
          () => titles({ category_ids: { $in: [categories.kraftPresente] } }),
          (found) => expect(found).toEqual(["Caixa Presente"])
        )
        expect(
          await titles({ category_ids: { $in: [categories.kraftDocinhos] } })
        ).toEqual(["Caixa Docinhos"])

        const faceted = await search({}, ["category_ids"])
        const counts = Object.fromEntries(
          faceted.facets.category_ids.values.map(
            ({ value, count }: { value: string; count: number }) => [value, count]
          )
        )
        expect(counts).toEqual(
          expect.objectContaining({
            [categories.ovo]: 1,
            [categories.kraftPresente]: 1,
            [categories.kraftDocinhos]: 1,
          })
        )
      })
    })

    describe("filtros e contagens", () => {
      let store: { headers: Record<string, string> }
      let admin: { headers: Record<string, string> }
      let attrs: Record<string, { id: string }>
      let products: Record<string, string>
      let channelId: string

      const createProduct = async (
        title: string,
        salesChannelId: string,
        status = ProductStatus.PUBLISHED
      ) => {
        const { result: [product] } = await createProductsWorkflow(getContainer()).run({
          input: {
            products: [
              {
                title,
                status,
                options: [{ title: "Tamanho", values: ["Único"] }],
                sales_channels: [{ id: salesChannelId }],
                variants: [{ title: "Único", options: { Tamanho: "Único" }, prices: [] }],
              },
            ],
          },
        })
        return product.id
      }

      const saveSpecs = async (productId: string, product: Record<string, unknown>) => {
        const res = await api.post(`/admin/products/${productId}/specs`, { product }, admin)
        expect(res.status).toBe(200)
      }

      beforeEach(async () => {
        const container = getContainer()
        const seeded = await seedStore(container, profile)
        store = { headers: { "x-publishable-api-key": seeded.publishableKey } }
        await container.resolve(Modules.SEARCH).reindex({ index: "product" })

        channelId = seeded.salesChannelId
        const user = await container
          .resolve(Modules.USER)
          .createUsers({ email: "admin@example.com" })
        const token = generateJwtToken(
          { actor_id: user.id, actor_type: "user" },
          { secret: process.env.JWT_SECRET, expiresIn: "1d" }
        )
        admin = { headers: { authorization: `Bearer ${token}` } }

        attrs = {}
        for (const [kind, label] of [
          ["material", "Kraft"],
          ["material", "Duplex"],
          ["color", "Branco"],
          ["color", "Preto"],
          ["window_type", "Com visor"],
        ]) {
          const res = await api.post("/admin/attribute-values", { kind, label }, admin)
          attrs[label] = res.data.attribute_value
        }

        const {
          result: [otherChannel],
        } = await createSalesChannelsWorkflow(container).run({
          input: { salesChannelsData: [{ name: "Outro canal" }] },
        })

        products = {
          P1: await createProduct("P1", seeded.salesChannelId),
          P2: await createProduct("P2", seeded.salesChannelId),
          P3: await createProduct("P3", seeded.salesChannelId),
          P4: await createProduct("P4", seeded.salesChannelId, ProductStatus.DRAFT),
          P5: await createProduct("P5", otherChannel.id),
        }
        await saveSpecs(products.P1, {
          material_id: attrs.Kraft.id,
          color_id: attrs.Branco.id,
          assembled_length_cm: 8,
          assembled_width_cm: 8,
          assembled_height_cm: 3,
        })
        await saveSpecs(products.P2, {
          material_id: attrs.Duplex.id,
          window_type_id: attrs["Com visor"].id,
          assembled_length_cm: 15.5,
          assembled_width_cm: 12,
          assembled_height_cm: 4,
        })
        await saveSpecs(products.P3, {
          material_id: attrs.Kraft.id,
          window_type_id: attrs["Com visor"].id,
        })
        await saveSpecs(products.P4, { material_id: attrs.Kraft.id })
        await saveSpecs(products.P5, { material_id: attrs.Kraft.id })
      })

      const search = async (
        filters: Record<string, unknown>,
        facets?: string[]
      ) => {
        const res = await api.post(
          "/store/search",
          {
            entity: "product",
            filters,
            ...(facets ? { search_options: { facets } } : {}),
          },
          store
        )
        return res.data.results[0]
      }

      const titles = async (filters: Record<string, unknown>) =>
        (await search(filters)).hits
          .map((hit: { document: { title: string } }) => hit.document.title)
          .sort()

      it("filtra por grupo com \"ou\" dentro e \"e\" entre grupos, e conta", async () => {
        await eventually(
          () => titles({ material: { $in: ["kraft"] } }),
          (found) => expect(found).toEqual(["P1", "P3"])
        )
        expect(
          await titles({
            material: { $in: ["kraft", "duplex"] },
            window_type: { $in: ["com-visor"] },
          })
        ).toEqual(["P2", "P3"])
        expect(await titles({ size: { $in: ["15.5x12x4"] } })).toEqual(["P2"])
        expect(await titles({ size: { $in: ["8x8x3"] } })).toEqual(["P1"])

        const faceted = await search({ window_type: { $in: ["com-visor"] } }, ["material"])
        const counts = Object.fromEntries(
          faceted.facets.material.values.map(
            ({ value, count }: { value: string; count: number }) => [value, count]
          )
        )
        expect(counts).toEqual({ kraft: 1, duplex: 1 })
      })

      it("reindexa ao gravar a ficha, sem esperar o job", async () => {
        await eventually(
          () => titles({ material: { $in: ["duplex"] } }),
          (found) => expect(found).toEqual(["P2"])
        )
        await saveSpecs(products.P2, { color_id: attrs.Preto.id })
        await eventually(
          () => titles({ color: { $in: ["preto"] } }),
          (found) => expect(found).toEqual(["P2"])
        )
      })

      it("reindexa quem usa o Atributo renomeado", async () => {
        await eventually(
          () => titles({ color: { $in: ["branco"] } }),
          (found) => expect(found).toEqual(["P1"])
        )
        const res = await api.post(
          `/admin/attribute-values/${attrs.Branco.id}`,
          { label: "Branco neve" },
          admin
        )
        expect(res.data.attribute_value.slug).toBe("branco-neve")

        await eventually(
          () => titles({ q: "neve" }),
          (found) => expect(found).toEqual(["P1"])
        )
        expect(await titles({ color: { $in: ["branco-neve"] } })).toEqual(["P1"])
        expect(await titles({ color: { $in: ["branco"] } })).toEqual([])
      })

      it("reindexa o produto da variante que usa o Atributo renomeado", async () => {
        const {
          result: [product],
        } = await createProductsWorkflow(getContainer()).run({
          input: {
            products: [
              {
                title: "P6",
                status: ProductStatus.PUBLISHED,
                options: [{ title: "Tamanho", values: ["Único"] }],
                sales_channels: [{ id: channelId }],
                variants: [{ title: "Único", options: { Tamanho: "Único" }, prices: [] }],
              },
            ],
          },
        })
        const res = await api.post(
          `/admin/products/${product.id}/specs`,
          { variants: [{ variant_id: product.variants[0].id, spec: { color_id: attrs.Preto.id } }] },
          admin
        )
        expect(res.status).toBe(200)
        await eventually(
          () => titles({ color: { $in: ["preto"] } }),
          (found) => expect(found).toEqual(["P6"])
        )

        await api.post(`/admin/attribute-values/${attrs.Preto.id}`, { label: "Preto fosco" }, admin)
        await eventually(
          () => titles({ color: { $in: ["preto-fosco"] } }),
          (found) => expect(found).toEqual(["P6"])
        )
      })

      it("o job reindexa e mantém os produtos", async () => {
        await eventually(
          () => titles({}),
          (found) => expect(found).toEqual(["P1", "P2", "P3"])
        )
        await expect(reindexProducts(getContainer())).resolves.toBeUndefined()
        await eventually(
          () => titles({ material: { $in: ["kraft"] } }),
          (found) => expect(found).toEqual(["P1", "P3"])
        )
        expect(await titles({})).toEqual(["P1", "P2", "P3"])
      })
    })

    describe("opção compartilhada", () => {
      it("reindexa os produtos ao trocar o valor da opção", async () => {
        const container = getContainer()
        const seeded = await seedStore(container, profile)
        const store = { headers: { "x-publishable-api-key": seeded.publishableKey } }
        await container.resolve(Modules.SEARCH).reindex({ index: "product" })
        const user = await container
          .resolve(Modules.USER)
          .createUsers({ email: "admin@example.com" })
        const token = generateJwtToken(
          { actor_id: user.id, actor_type: "user" },
          { secret: process.env.JWT_SECRET, expiresIn: "1d" }
        )
        const admin = { headers: { authorization: `Bearer ${token}` } }

        // Opção global (não exclusiva), ligada ao produto por id.
        const [option] = await container
          .resolve(Modules.PRODUCT)
          .createProductOptions([{ title: "Tamanho", values: ["Pequeno"] }])
        await createProductsWorkflow(container).run({
          input: {
            products: [
              {
                title: "Caixa compartilhada",
                status: ProductStatus.PUBLISHED,
                options: [{ id: option.id }],
                sales_channels: [{ id: seeded.salesChannelId }],
                variants: [{ title: "Pequeno", options: { Tamanho: "Pequeno" }, prices: [] }],
              },
            ],
          },
        })

        const titles = async (value: string) =>
          (
            await api.post(
              "/store/search",
              { entity: "product", filters: { option_values: { $in: [value] } } },
              store
            )
          ).data.results[0].hits.map((hit: { document: { title: string } }) => hit.document.title)
        await eventually(
          () => titles("Tamanho:Pequeno"),
          (found) => expect(found).toEqual(["Caixa compartilhada"])
        )

        const res = await api.post(
          `/admin/product-options/${option.id}/values/${option.values[0].id}`,
          { value: "Gigante" },
          admin
        )
        expect(res.status).toBe(200)
        await eventually(
          () => titles("Tamanho:Gigante"),
          (found) => expect(found).toEqual(["Caixa compartilhada"])
        )
        expect(await titles("Tamanho:Pequeno")).toEqual([])
      })
    })
  },
})
