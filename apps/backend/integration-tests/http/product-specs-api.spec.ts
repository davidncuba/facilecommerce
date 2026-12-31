import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  ContainerRegistrationKeys,
  generateJwtToken,
  Modules,
  ProductStatus,
} from "@medusajs/framework/utils"
import {
  createProductsWorkflow,
  createSalesChannelsWorkflow,
} from "@medusajs/medusa/core-flows"
import { createStep, createWorkflow } from "@medusajs/framework/workflows-sdk"
import { seedStore } from "../../src/lib/seed/seed-store"
import { loadStoreProfile } from "../../src/lib/store-profile"
import { PRODUCT_SPECS_MODULE } from "../../src/modules/product-specs"
import ProductSpecsModuleService from "../../src/modules/product-specs/service"
import { UpsertProductSpecsInput } from "../../src/workflows/product-specs/steps/plan-product-specs"
import { upsertProductSpecsWorkflow } from "../../src/workflows/product-specs/upsert-product-specs"

jest.setTimeout(120_000)
const profile = loadStoreProfile(`${__dirname}/../../../../stores/yespack/profile.json`)

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let admin: { headers: Record<string, string> }
    let store: { headers: Record<string, string> }
    let salesChannelId: string

    beforeEach(async () => {
      const container = getContainer()
      const seeded = await seedStore(container, profile)
      salesChannelId = seeded.salesChannelId
      store = { headers: { "x-publishable-api-key": seeded.publishableKey } }
      const user = await container
        .resolve(Modules.USER)
        .createUsers({ email: "admin@example.com" })
      const token = generateJwtToken(
        { actor_id: user.id, actor_type: "user" },
        { secret: process.env.JWT_SECRET, expiresIn: "1d" }
      )
      admin = { headers: { authorization: `Bearer ${token}` } }
    })

    let productNumber = 0
    const createProduct = async (
      status: ProductStatus = ProductStatus.PUBLISHED,
      channelId: string = salesChannelId
    ) => {
      const { result: [product] } = await createProductsWorkflow(getContainer()).run({
        input: {
          products: [
            {
              title: `[FICTÍCIO] Caixa ${++productNumber}`,
              status,
              options: [{ title: "Tamanho", values: ["P", "G"] }],
              sales_channels: [{ id: channelId }],
              variants: ["P", "G"].map((size, index) => ({
                title: size,
                variant_rank: index,
                weight: 50 + index,
                length: 10,
                width: 8,
                height: 3,
                options: { Tamanho: size },
                prices: [],
              })),
            },
          ],
        },
      })
      const byTitle = Object.fromEntries(product.variants.map((v) => [v.title, v.id]))
      return { id: product.id, title: product.title, p: byTitle.P, g: byTitle.G }
    }

    const createAttribute = async (kind: string, label: string) => {
      const res = await api.post("/admin/attribute-values", { kind, label }, admin)
      expect(res.status).toBe(200)
      return res.data.attribute_value
    }

    const saveSpecs = (productId: string, body: unknown) =>
      api
        .post(`/admin/products/${productId}/specs`, body, admin)
        .catch((e: any) => e.response)

    const readSpecs = async (productId: string) =>
      (await api.get(`/admin/products/${productId}/specs`, admin)).data

    const specs = () =>
      getContainer().resolve<ProductSpecsModuleService>(PRODUCT_SPECS_MODULE)

    describe("atributos", () => {
      it("cria, filtra, edita e exclui", async () => {
        const kraft = await createAttribute("material", "Kraft")
        const white = await createAttribute("color", "Branco")

        const list = await api.get("/admin/attribute-values?kind=material&status=active", admin)
        expect(list.data.attribute_values.map((v: any) => v.id)).toEqual([kraft.id])
        expect(list.data.count).toBe(1)

        const edited = await api.post(
          `/admin/attribute-values/${kraft.id}`,
          { label: "Kraft Natural", status: "review" },
          admin
        )
        expect(edited.data.attribute_value).toMatchObject({
          slug: "kraft-natural",
          status: "review",
        })

        const removed = await api.delete(`/admin/attribute-values/${white.id}`, admin)
        expect(removed.data).toMatchObject({ id: white.id, deleted: true })
        const after = await api.get("/admin/attribute-values", admin)
        expect(after.data.attribute_values.map((v: any) => v.id)).toEqual([kraft.id])
      })

      it("recusa corpo inválido, duplicado e id inexistente", async () => {
        const post = (url: string, body: unknown) =>
          api.post(url, body, admin).catch((e: any) => e.response)
        const kraft = await createAttribute("material", "Kraft")

        expect((await post("/admin/attribute-values", { kind: "outro", label: "X" })).status).toBe(400)
        expect((await post("/admin/attribute-values", { kind: "material", label: "X", slug: "y" })).status).toBe(400)
        expect((await post(`/admin/attribute-values/${kraft.id}`, { kind: "color" })).status).toBe(400)
        expect([400, 422]).toContain(
          (await post("/admin/attribute-values", { kind: "material", label: "KRAFT" })).status
        )
        expect((await post("/admin/attribute-values/attrval_nao_existe", { label: "X" })).status).toBe(404)
      })

      it("exige autenticação de admin", async () => {
        const res = await api.get("/admin/attribute-values").catch((e: any) => e.response)
        expect(res.status).toBe(401)
      })

      it("recusa com 409 a exclusão de valor em uso", async () => {
        const product = await createProduct()
        const kraft = await createAttribute("material", "Kraft")
        const white = await createAttribute("color", "Branco")
        await saveSpecs(product.id, {
          product: { material_id: kraft.id },
          variants: [{ variant_id: product.p, spec: { color_id: white.id } }],
        })

        for (const id of [kraft.id, white.id]) {
          const res = await api
            .delete(`/admin/attribute-values/${id}`, admin)
            .catch((e: any) => e.response)
          expect(res.status).toBe(409)
          expect(res.data).toEqual({
            type: "conflict",
            message: `O valor está em uso e não pode ser excluído. Troque nestes produtos antes: ${product.title}.`,
            products: [{ id: product.id, title: product.title }],
          })
        }
        expect(await specs().listAttributeValues()).toHaveLength(2)
      })

      it("recusa com 409 passar para review um valor em uso na ficha, e aceita sem uso", async () => {
        const product = await createProduct()
        const kraft = await createAttribute("material", "Kraft")
        const duplex = await createAttribute("material", "Duplex")
        await saveSpecs(product.id, {
          variants: [{ variant_id: product.g, spec: { material_id: kraft.id } }],
        })

        const refused = await api
          .post(`/admin/attribute-values/${kraft.id}`, { status: "review" }, admin)
          .catch((e: any) => e.response)
        expect(refused.status).toBe(409)
        expect(refused.data).toEqual({
          type: "conflict",
          message: `O valor está em uso e não pode ser desativado. Troque nestes produtos antes: ${product.title}.`,
          products: [{ id: product.id, title: product.title }],
        })
        expect((await specs().retrieveAttributeValue(kraft.id)).status).toBe("active")

        // Renomear um valor em uso continua possível.
        const renamed = await api.post(`/admin/attribute-values/${kraft.id}`, { label: "Kraft Natural" }, admin)
        expect(renamed.data.attribute_value.slug).toBe("kraft-natural")

        const ok = await api.post(`/admin/attribute-values/${duplex.id}`, { status: "review" }, admin)
        expect(ok.data.attribute_value.status).toBe("review")
      })

      it("recusa com 409 excluir um valor usado só na ficha de uma variante", async () => {
        const product = await createProduct()
        const white = await createAttribute("color", "Branco")
        await saveSpecs(product.id, {
          variants: [{ variant_id: product.p, spec: { color_id: white.id } }],
        })

        const res = await api
          .delete(`/admin/attribute-values/${white.id}`, admin)
          .catch((e: any) => e.response)
        expect(res.status).toBe(409)
        expect(res.data.products).toEqual([{ id: product.id, title: product.title }])
      })

      // A recusa conta as fichas no módulo: não depende de achar o produto pelo link.
      it("recusa com 409 excluir e revisar um valor numa ficha de variante sem produto", async () => {
        const white = await createAttribute("color", "Branco")
        await specs().createVariantSpecs({ color_id: white.id })

        for (const call of [
          () => api.delete(`/admin/attribute-values/${white.id}`, admin),
          () => api.post(`/admin/attribute-values/${white.id}`, { status: "review" }, admin),
        ]) {
          const res = await call().catch((e: any) => e.response)
          expect(res.status).toBe(409)
          expect(res.data.products).toEqual([])
        }
        expect(await specs().retrieveAttributeValue(white.id)).toMatchObject({
          status: "active",
        })
      })
    })

    describe("especificações no admin", () => {
      it("salva produto e variante e devolve valores e herança", async () => {
        const product = await createProduct()
        const kraft = await createAttribute("material", "Kraft")

        const saved = await saveSpecs(product.id, {
          product: {
            material_id: kraft.id,
            min_quantity: 10,
            step_quantity: 5,
            grammage_gsm: 300,
          },
          variants: [
            {
              variant_id: product.p,
              spec: { grammage_gsm: 350, assembled_length_cm: 9999.99 },
            },
          ],
        })
        expect(saved.status).toBe(200)

        const data = await readSpecs(product.id)
        expect(saved.data).toEqual(data)
        const ref = { id: kraft.id, label: "Kraft", slug: "kraft" }
        expect(data.product).toMatchObject({ material: ref, min_quantity: 10, grammage_gsm: 300 })
        const [p, g] = data.variants
        expect(p).toMatchObject({ variant_id: product.p, title: "P" })
        expect(p.spec).toMatchObject({ grammage_gsm: 350, min_quantity: null, material: null })
        expect(p.resolved).toMatchObject({
          material: ref,
          grammage_gsm: 350,
          min_quantity: 10,
          step_quantity: 5,
          assembled_length_cm: 9999.99,
        })
        expect(p.resolved.inherited).toMatchObject({
          material: true,
          min_quantity: true,
          grammage_gsm: false,
        })
        expect(g).toMatchObject({ variant_id: product.g, spec: null })
        expect(g.resolved).toMatchObject({ grammage_gsm: 300, min_quantity: 10 })
      })

      it("devolve os dados de envio e o peso calculado de cada variante", async () => {
        const product = await createProduct()
        const products = getContainer().resolve(Modules.PRODUCT)
        await products.updateProductVariants(product.p, { weight: null })
        const shipping = async () =>
          (await readSpecs(product.id)).variants.map((v: any) => ({
            shipping: v.shipping,
            computed: v.computed_weight_g,
          }))

        // Sem peso e sem gramatura não há o que calcular; com peso, é o peso.
        expect(await shipping()).toEqual([
          {
            shipping: { length: 10, width: 8, height: 3, weight: null },
            computed: null,
          },
          {
            shipping: { length: 10, width: 8, height: 3, weight: 51 },
            computed: 51,
          },
        ])

        const saved = await saveSpecs(product.id, {
          product: { grammage_gsm: 300 },
        })
        expect(saved.data.variants.map((v: any) => v.computed_weight_g)).toEqual(
          [2.4, 51]
        )

        // A gramatura própria da variante vale; peso zero conta como vazio.
        await saveSpecs(product.id, {
          variants: [{ variant_id: product.g, spec: { grammage_gsm: 500 } }],
        })
        await products.updateProductVariants(product.g, { weight: 0 })
        expect((await shipping()).map((v: any) => v.computed)).toEqual([2.4, 4])

        await products.updateProductVariants(product.p, { length: null })
        expect((await shipping())[0].computed).toBeNull()
      })

      it("campo ausente é mantido, null volta a herdar, sem duplicar registros", async () => {
        const product = await createProduct()
        await saveSpecs(product.id, {
          product: { grammage_gsm: 300 },
          variants: [{ variant_id: product.p, spec: { grammage_gsm: 350, production_days: 7 } }],
        })
        await saveSpecs(product.id, {
          product: { production_days: 3 },
          variants: [{ variant_id: product.p, spec: { grammage_gsm: null } }],
        })

        const data = await readSpecs(product.id)
        expect(data.product).toMatchObject({ grammage_gsm: 300, production_days: 3 })
        expect(data.variants[0].spec).toMatchObject({ grammage_gsm: null, production_days: 7 })
        expect(data.variants[0].resolved.grammage_gsm).toBe(300)
        expect(await specs().listProductSpecs()).toHaveLength(1)
        expect(await specs().listVariantSpecs()).toHaveLength(1)
      })

      it("recusa mínimo que não é múltiplo do passo, dizendo onde", async () => {
        const product = await createProduct()

        const atProduct = await saveSpecs(product.id, {
          product: { min_quantity: 10, step_quantity: 4 },
        })
        expect(atProduct.status).toBe(400)
        expect(atProduct.data.message).toContain("múltiplo")

        const atVariant = await saveSpecs(product.id, {
          variants: [{ variant_id: product.g, spec: { min_quantity: 10, step_quantity: 4 } }],
        })
        expect(atVariant.status).toBe(400)
        expect(atVariant.data.message).toContain("múltiplo")
        expect(atVariant.data.message).toContain('"G"')

        // Passo sozinho contra o mínimo padrão (1).
        const alone = await saveSpecs(product.id, { product: { step_quantity: 5 } })
        expect(alone.status).toBe(400)
        expect(await specs().listProductSpecs()).toHaveLength(0)
      })

      it("valida o par resultante com os valores já gravados", async () => {
        const product = await createProduct()
        await saveSpecs(product.id, {
          product: { min_quantity: 10, step_quantity: 5 },
          variants: [{ variant_id: product.g, spec: { min_quantity: 20 } }],
        })

        // G fica com mínimo 20 próprio e passo herdado.
        const res = await saveSpecs(product.id, {
          product: { min_quantity: 30, step_quantity: 15 },
        })
        expect(res.status).toBe(400)
        expect(res.data.message).toContain('"G"')
        expect((await readSpecs(product.id)).product).toMatchObject({
          min_quantity: 10,
          step_quantity: 5,
        })
      })

      it("recusa atributo inexistente ou de outro tipo, variante alheia e números enormes", async () => {
        const product = await createProduct()
        const other = await createProduct()
        const white = await createAttribute("color", "Branco")
        const bodies = [
          { product: { material_id: white.id } },
          { product: { color_id: "attrval_nao_existe" } },
          { variants: [{ variant_id: other.p, spec: { grammage_gsm: 1 } }] },
          {
            variants: [
              { variant_id: product.p, spec: { grammage_gsm: 1 } },
              { variant_id: product.p, spec: { grammage_gsm: 2 } },
            ],
          },
          { product: { grammage_gsm: 1e12 } },
          { product: { assembled_width_cm: 10000 } },
          { product: { slug: "x" } },
        ]

        for (const body of bodies) {
          expect((await saveSpecs(product.id, body)).status).toBe(400)
        }
        expect(await specs().listProductSpecs()).toHaveLength(0)
        expect(await specs().listVariantSpecs()).toHaveLength(0)
      })

      it("devolve 404 para produto inexistente", async () => {
        const read = await api
          .get("/admin/products/prod_nao_existe/specs", admin)
          .catch((e: any) => e.response)
        expect(read.status).toBe(404)
        expect((await saveSpecs("prod_nao_existe", { product: {} })).status).toBe(404)
      })

      it("desfaz a gravação quando o workflow falha depois", async () => {
        const product = await createProduct()
        await saveSpecs(product.id, { product: { grammage_gsm: 300 } })
        const failStep = createStep("falha-forcada", async () => {
          throw new Error("falha forçada")
        })
        const failingWorkflow = createWorkflow(
          "gravar-especificacoes-e-falhar",
          function (input: UpsertProductSpecsInput) {
            upsertProductSpecsWorkflow.runAsStep({ input })
            failStep()
          }
        )

        const { errors } = await failingWorkflow(getContainer()).run({
          input: {
            product_id: product.id,
            product: { grammage_gsm: 400 },
            variants: [{ variant_id: product.p, spec: { grammage_gsm: 500 } }],
          },
          throwOnError: false,
        })

        expect(errors).toHaveLength(1)
        expect((await readSpecs(product.id)).product.grammage_gsm).toBe(300)
        expect(await specs().listVariantSpecs()).toHaveLength(0)
        const { data: [variant] } = await getContainer()
          .resolve(ContainerRegistrationKeys.QUERY)
          .graph({
            entity: "product_variant",
            fields: ["variant_spec.id"],
            filters: { id: product.p },
          })
        expect((variant as any).variant_spec).toBeFalsy()
      })
    })

    describe("loja", () => {
      const readStore = (productId: string, config: object = store) =>
        api.get(`/store/products/${productId}/specs`, config).catch((e: any) => e.response)

      it("devolve a especificação resolvida, sem herança", async () => {
        const product = await createProduct()
        await saveSpecs(product.id, {
          product: { min_quantity: 10, step_quantity: 5 },
          variants: [{ variant_id: product.g, spec: { grammage_gsm: 350 } }],
        })

        const res = await readStore(product.id)

        expect(res.status).toBe(200)
        expect(res.data.variants).toHaveLength(2)
        expect(res.data.variants[1]).toEqual({
          variant_id: product.g,
          weight: 51,
          length: 10,
          width: 8,
          height: 3,
          spec: {
            material: null,
            color: null,
            window_type: null,
            grammage_gsm: 350,
            assembled_length_cm: null,
            assembled_width_cm: null,
            assembled_height_cm: null,
            min_quantity: 10,
            step_quantity: 5,
            production_days: null,
          },
        })
      })

      it("devolve mínimo e passo 1 para produto sem especificação", async () => {
        const product = await createProduct()

        const res = await readStore(product.id)

        expect(res.status).toBe(200)
        expect(res.data.variants).toHaveLength(2)
        for (const variant of res.data.variants) {
          expect(variant.spec).toEqual({
            material: null,
            color: null,
            window_type: null,
            grammage_gsm: null,
            assembled_length_cm: null,
            assembled_width_cm: null,
            assembled_height_cm: null,
            min_quantity: 1,
            step_quantity: 1,
            production_days: null,
          })
        }
      })

      it("exige a chave publicável", async () => {
        const product = await createProduct()
        const res = await readStore(product.id, {})
        expect([400, 401]).toContain(res.status)
      })

      it("devolve 404 para rascunho, outro canal e inexistente", async () => {
        const draft = await createProduct(ProductStatus.DRAFT)
        const { result: [channel] } = await createSalesChannelsWorkflow(getContainer()).run({
          input: { salesChannelsData: [{ name: "Outro canal" }] },
        })
        const elsewhere = await createProduct(ProductStatus.PUBLISHED, channel.id)

        for (const id of [draft.id, elsewhere.id, "prod_nao_existe"]) {
          expect((await readStore(id)).status).toBe(404)
        }
      })
    })
  },
})
