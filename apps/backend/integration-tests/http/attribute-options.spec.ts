import path from "path"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { generateJwtToken, Modules, ProductStatus } from "@medusajs/framework/utils"
import { createProductsWorkflow } from "@medusajs/medusa/core-flows"
import { PRODUCT_SPECS_MODULE } from "../../src/modules/product-specs"
import ProductSpecsModuleService from "../../src/modules/product-specs/service"
import { attributeOptionError } from "../../src/lib/product-specs/attribute-options"
import { seedStore } from "../../src/lib/seed/seed-store"
import { loadStoreProfile } from "../../src/lib/store-profile"

jest.setTimeout(120_000)

const onPath = path.resolve(__dirname, "../../../../stores/yespack/profile.json")
// Perfil sem `attributeOptions`: nenhuma opção é conferida.
const offPath = path.resolve(__dirname, "../fixtures/profile-attribute-options-off.json")
const useProfile = (file: string) => {
  process.env.STORE_PROFILE_PATH = file
}

const PETROLEO = attributeOptionError("color", "Azul petróleo")

/** A cópia para a ficha roda num subscriber, fora da requisição. */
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
    let admin: { headers: Record<string, string> }
    let colors: Record<string, string>

    beforeEach(async () => {
      useProfile(onPath)
      const container = getContainer()
      const user = await container
        .resolve(Modules.USER)
        .createUsers({ email: "admin@example.com" })
      const token = generateJwtToken(
        { actor_id: user.id, actor_type: "user" },
        { secret: process.env.JWT_SECRET, expiresIn: "1d" }
      )
      admin = { headers: { authorization: `Bearer ${token}` } }

      const specs = container.resolve<ProductSpecsModuleService>(PRODUCT_SPECS_MODULE)
      const created = await specs.createAttributeValues([
        { kind: "color", label: "Kraft" },
        { kind: "color", label: "Branco" },
        { kind: "color", label: "Preto" },
        { kind: "color", label: "Azul petróleo", status: "review" },
        { kind: "window_type", label: "Com visor" },
      ])
      colors = Object.fromEntries(created.map((v) => [v.label, v.id]))
    })
    afterEach(() => useProfile(onPath))

    const post = (url: string, body: unknown) =>
      api.post(url, body, admin).catch((e: any) => e.response)
    const get = async (url: string) => (await api.get(url, admin)).data

    const expectRefused = (res: any, message = PETROLEO) => {
      expect(res.status).toBe(400)
      expect(res.data.message).toBe(message)
    }

    const productBody = (values: string[], title = "Cor") => ({
      title: "[FICTÍCIO] Caixa",
      options: [{ title, values }],
      variants: values.map((value) => ({
        title: value,
        options: { [title]: value },
        prices: [],
      })),
    })

    const productCount = async () =>
      (await getContainer().resolve(Modules.PRODUCT).listProducts({}, { take: null }))
        .length

    const optionValues = async (id: string) =>
      (await get(`/admin/product-options/${id}`)).product_option.values
        .map((v: any) => v.value)
        .sort()

    const createOption = async (title: string, values: string[]) => {
      const res = await post("/admin/product-options", { title, values })
      expect(res.status).toBe(200)
      return res.data.product_option
    }

    /** Opção gravada com o perfil sem conferência, como um valor antigo. */
    const legacyOption = async (title: string, values: string[]) => {
      useProfile(offPath)
      const option = await createOption(title, values)
      useProfile(onPath)
      return option
    }

    const productOptions = async (id: string) =>
      (await get(`/admin/products/${id}?fields=options.title,options.values.value`))
        .product.options

    describe("produto com opção Cor", () => {
      it("troca o valor pelo rótulo da lista", async () => {
        const res = await post("/admin/products", productBody(["kráft", "Branco"]))
        expect(res.status).toBe(200)
        const [option] = res.data.product.options
        expect(option.values.map((v: any) => v.value).sort()).toEqual(["Branco", "Kraft"])
      })

      it("recusa um valor fora da lista e não cria o produto", async () => {
        expectRefused(await post("/admin/products", productBody(["Branco", "Azul petróleo"])))
        expect(await productCount()).toBe(0)
      })

      it("recusa um visor fora da lista", async () => {
        expectRefused(
          await post("/admin/products", productBody(["Janela"], "visor")),
          attributeOptionError("window_type", "Janela")
        )
      })

      it("a opção Tamanho aceita qualquer valor", async () => {
        const res = await post("/admin/products", productBody(["Azul petróleo"], "Tamanho"))
        expect(res.status).toBe(200)
      })

      it("sem attributeOptions no perfil, aceita qualquer cor", async () => {
        useProfile(offPath)
        const res = await post("/admin/products", productBody(["Azul"]))
        expect(res.status).toBe(200)
        expect(res.data.product.options[0].values[0].value).toBe("Azul")
      })

      it("recusa pelo POST /admin/products/batch", async () => {
        const res = await post("/admin/products/batch", {
          create: [productBody(["Azul petróleo"])],
        })
        expectRefused(res)
        expect(await productCount()).toBe(0)
      })
    })

    describe("opções compartilhadas", () => {
      it("POST /admin/product-options troca pelo rótulo e recusa fora da lista", async () => {
        const option = await createOption("Cor", ["branco"])
        expect(await optionValues(option.id)).toEqual(["Branco"])

        expectRefused(await post("/admin/product-options", { title: "COR", values: ["Azul petróleo"] }))
        const list = await get("/admin/product-options?title=COR")
        expect(list.product_options).toHaveLength(0)
      })

      it("POST /admin/product-options/:id recusa valor novo e título novo", async () => {
        const option = await createOption("Cor", ["Branco"])
        expectRefused(
          await post(`/admin/product-options/${option.id}`, { values: ["Branco", "Azul petróleo"] })
        )
        expect(await optionValues(option.id)).toEqual(["Branco"])

        const size = await createOption("Tamanho", ["Janela"])
        expectRefused(
          await post(`/admin/product-options/${size.id}`, { title: "Visor" }),
          attributeOptionError("window_type", "Janela")
        )
        expect((await get(`/admin/product-options/${size.id}`)).product_option.title).toBe("Tamanho")
      })

      it("POST /admin/product-options/:id/values/:value_id confere o valor (middleware)", async () => {
        const option = await createOption("Cor", ["Branco"])
        const valueId = option.values[0].id
        const url = `/admin/product-options/${option.id}/values/${valueId}`

        expectRefused(await post(url, { value: "Azul petróleo" }))
        expect(await optionValues(option.id)).toEqual(["Branco"])

        const res = await post(url, { value: "preto" })
        expect(res.status).toBe(200)
        expect(res.data.product_option_value.value).toBe("Preto")
      })

      it("POST /admin/products/:id recusa ligar uma opção fora da lista", async () => {
        const res = await post("/admin/products", productBody(["P"], "Tamanho"))
        const product = res.data.product
        const legacy = await legacyOption("Cor", ["Azul"])

        expectRefused(
          await post(`/admin/products/${product.id}`, {
            option_ids: [product.options[0].id, legacy.id],
          }),
          attributeOptionError("color", "Azul")
        )
        expect((await productOptions(product.id)).map((o: any) => o.title)).toEqual(["Tamanho"])
      })

      it("POST /admin/products/:id/options/batch confere opções novas, ligadas e valores novos (middleware)", async () => {
        const product = (await post("/admin/products", productBody(["Kraft"]))).data.product
        const url = `/admin/products/${product.id}/options/batch`
        const cor = product.options[0]

        expectRefused(await post(url, { add: [{ title: "Visor", values: ["Janela"] }] }),
          attributeOptionError("window_type", "Janela"))
        const legacy = await legacyOption("VISOR", ["Janela"])
        expectRefused(await post(url, { add: [legacy.id] }), attributeOptionError("window_type", "Janela"))
        expectRefused(
          await post(url, { update: [{ product_option_id: cor.id, add: [{ value: "Azul petróleo" }] }] })
        )
        expect(await productOptions(product.id)).toEqual([
          expect.objectContaining({ title: "Cor", values: [expect.objectContaining({ value: "Kraft" })] }),
        ])

        const ok = await post(url, { update: [{ product_option_id: cor.id, add: [{ value: "branco" }] }] })
        expect(ok.status).toBe(200)
        const [after] = await productOptions(product.id)
        expect(after.values.map((v: any) => v.value).sort()).toEqual(["Branco", "Kraft"])

        // A opção criada é gravada com o rótulo, e `ranks` acompanha a troca.
        const visor = await post(url, {
          add: [{ title: "Visor", values: ["com visor"], ranks: { "com visor": 0 } }],
        })
        expect(visor.status).toBe(200)
        const created = (await productOptions(product.id)).find((o: any) => o.title === "Visor")
        expect(created.values.map((v: any) => v.value)).toEqual(["Com visor"])
      })
    })

    describe("produto com valor antigo fora da lista", () => {
      // Gravado direto pelo módulo, sem hooks nem middlewares.
      const legacyProduct = async () => {
        const products = getContainer().resolve(Modules.PRODUCT)
        const [product] = await products.createProducts([
          { title: "[FICTÍCIO] Antiga", options: [{ title: "Cor", values: ["Azul"] }] },
        ])
        const [bad, good] = await products.createProductOptions([
          { title: "VISOR", values: ["Janela"] },
          { title: "Visor", values: ["com visor"] },
        ])
        const cor = product.options[0]
        expect(cor).toMatchObject({ title: "Cor" })
        return { product, cor, bad, good }
      }

      it("aceita editar o produto sem mexer nas opções", async () => {
        const { product } = await legacyProduct()
        const res = await post(`/admin/products/${product.id}`, { title: "[FICTÍCIO] Nova" })
        expect(res.status).toBe(200)
        expect(res.data.product.title).toBe("[FICTÍCIO] Nova")
      })

      it("recusa ligar uma opção fora da lista e troca pelo rótulo a que está na lista", async () => {
        const { product, cor, bad, good } = await legacyProduct()
        const url = `/admin/products/${product.id}`
        const janela = attributeOptionError("window_type", "Janela")

        expectRefused(await post(url, { option_ids: [cor.id, bad.id] }), janela)
        expectRefused(
          await post("/admin/products/batch", {
            update: [{ id: product.id, option_ids: [cor.id, bad.id] }],
          }),
          janela
        )
        expect((await productOptions(product.id)).map((o: any) => o.title)).toEqual(["Cor"])

        const res = await post(url, { title: "[FICTÍCIO] Nova", option_ids: [cor.id, good.id] })
        expect(res.status).toBe(200)
        const options = await productOptions(product.id)
        expect(options.map((o: any) => o.title)).toEqual(["Cor", "Visor"])
        expect(options[1].values.map((v: any) => v.value)).toEqual(["Com visor"])
        // O valor antigo da opção que já estava no produto não muda.
        expect(options[0].values.map((v: any) => v.value)).toEqual(["Azul"])
      })
    })

    describe("ficha técnica da variante", () => {
      const variantColor = async (productId: string, variantId: string) =>
        (await get(`/admin/products/${productId}/specs`)).variants.find(
          (v: any) => v.variant_id === variantId
        )?.spec?.color?.label ?? null

      it("recebe a cor da opção e recusa outra cor", async () => {
        const res = await post("/admin/products", {
          title: "[FICTÍCIO] Caixa",
          options: [
            { title: "Cor", values: ["Branco"] },
            { title: "Tamanho", values: ["P"] },
          ],
          variants: [{ title: "Branco P", options: { Cor: "Branco", Tamanho: "P" }, prices: [] }],
        })
        expect(res.status).toBe(200)
        const product = res.data.product
        const variantId = product.variants[0].id

        await eventually(
          () => variantColor(product.id, variantId),
          (label) => expect(label).toBe("Branco")
        )

        const refused = await post(`/admin/products/${product.id}/specs`, {
          variants: [{ variant_id: variantId, spec: { color_id: colors.Preto } }],
        })
        expectRefused(refused, "A cor desta variante vem da opção Cor. Altere a opção do produto.")

        // Os outros campos continuam editáveis, e a mesma cor passa.
        const ok = await post(`/admin/products/${product.id}/specs`, {
          variants: [{ variant_id: variantId, spec: { color_id: colors.Branco, min_quantity: 50 } }],
        })
        expect(ok.status).toBe(200)
      })

      it("acompanha a troca do valor da opção", async () => {
        const product = (await post("/admin/products", productBody(["Branco"]))).data.product
        const variantId = product.variants[0].id
        await eventually(
          () => variantColor(product.id, variantId),
          (label) => expect(label).toBe("Branco")
        )
        const option = product.options[0]
        const res = await post(
          `/admin/product-options/${option.id}/values/${option.values[0].id}`,
          { value: "Preto" }
        )
        expect(res.status).toBe(200)
        await eventually(
          () => variantColor(product.id, variantId),
          (label) => expect(label).toBe("Preto")
        )
      })

      it("variante sem opção Cor continua editável", async () => {
        const product = (await post("/admin/products", productBody(["P"], "Tamanho"))).data.product
        const variantId = product.variants[0].id
        const res = await post(`/admin/products/${product.id}/specs`, {
          variants: [{ variant_id: variantId, spec: { color_id: colors.Preto } }],
        })
        expect(res.status).toBe(200)
        expect(await variantColor(product.id, variantId)).toBe("Preto")
      })
    })

    describe("Atributo renomeado ou em uso", () => {
      const inUse = (action: string, titles: string[]) =>
        `O valor está em uso e não pode ser ${action}. Troque nestes produtos antes: ${titles.join(", ")}.`

      const expectInUse = (res: any, action: string, products: { id: string; title: string }[]) => {
        expect(res.status).toBe(409)
        expect(res.data).toEqual({
          type: "conflict",
          message: inUse(action, products.map((p) => p.title)),
          products: products.map(({ id, title }) => ({ id, title })),
        })
      }

      /** Produto só com a opção, sem variantes: nenhuma ficha recebe a cor. */
      const optionOnlyProduct = async (title: string, values: string[]) => {
        const [product] = await getContainer()
          .resolve(Modules.PRODUCT)
          .createProducts([{ title, options: [{ title: "Cor", values }] }])
        return product
      }

      it("renomeia em cascata os valores das opções e reindexa a busca", async () => {
        const container = getContainer()
        const seeded = await seedStore(
          container,
          loadStoreProfile(onPath)
        )
        await container.resolve(Modules.SEARCH).reindex({ index: "product" })
        const store = { headers: { "x-publishable-api-key": seeded.publishableKey } }

        const res = await post("/admin/products", {
          ...productBody(["Branco", "Preto"]),
          status: ProductStatus.PUBLISHED,
          sales_channels: [{ id: seeded.salesChannelId }],
        })
        expect(res.status).toBe(200)
        const product = res.data.product
        // Valor com outra grafia em outra opção Cor, também trocado.
        const other = await optionOnlyProduct("[FICTÍCIO] Outra", ["branco"])

        const titles = async (color: string) =>
          (
            await api.post(
              "/store/search",
              { entity: "product", filters: { color: { $in: [color] } } },
              store
            )
          ).data.results[0].hits.map((hit: any) => hit.document.title)
        await eventually(() => titles("branco"), (found) => expect(found).toEqual([product.title]))

        const renamed = await post(`/admin/attribute-values/${colors.Branco}`, { label: "Branco neve" })
        expect(renamed.status).toBe(200)
        expect(renamed.data.attribute_value.slug).toBe("branco-neve")

        expect((await productOptions(product.id))[0].values.map((v: any) => v.value).sort()).toEqual([
          "Branco neve",
          "Preto",
        ])
        expect((await productOptions(other.id))[0].values.map((v: any) => v.value)).toEqual(["Branco neve"])
        await eventually(
          () => titles("branco-neve"),
          (found) => expect(found).toEqual([product.title])
        )
        expect(await titles("branco")).toEqual([])
      })

      it("recusa passar para review um Atributo usado por opção ou ficha", async () => {
        const byOption = await optionOnlyProduct("[FICTÍCIO] Com opção", ["Preto"])
        expectInUse(
          await post(`/admin/attribute-values/${colors.Preto}`, { status: "review" }),
          "desativado",
          [byOption]
        )

        const bySpec = (await post("/admin/products", productBody(["P"], "Tamanho"))).data.product
        const saved = await post(`/admin/products/${bySpec.id}/specs`, {
          product: { color_id: colors.Kraft },
        })
        expect(saved.status).toBe(200)
        expectInUse(
          await post(`/admin/attribute-values/${colors.Kraft}`, { status: "review" }),
          "desativado",
          [bySpec]
        )

        const values = await get("/admin/attribute-values?kind=color")
        const statuses = Object.fromEntries(
          values.attribute_values.map((v: any) => [v.label, v.status])
        )
        expect(statuses).toMatchObject({ Preto: "active", Kraft: "active" })
      })

      it("recusa excluir um Atributo usado só por opção", async () => {
        const product = await optionOnlyProduct("[FICTÍCIO] Com opção", ["preto"])
        const res = await getContainer()
          .resolve(Modules.PRODUCT)
          .listProducts({ id: product.id }, { relations: ["options.values"] })
        expect(res[0].options[0].values.map((v) => v.value)).toEqual(["preto"])

        const removed = await api
          .delete(`/admin/attribute-values/${colors.Preto}`, admin)
          .catch((e: any) => e.response)
        expectInUse(removed, "excluído", [product])
        expect((await get("/admin/attribute-values?kind=color")).attribute_values.map((v: any) => v.label))
          .toContain("Preto")
      })

      it("aceita desativar e excluir sem uso", async () => {
        await optionOnlyProduct("[FICTÍCIO] Com opção", ["Branco"])
        const review = await post(`/admin/attribute-values/${colors.Preto}`, { status: "review" })
        expect(review.status).toBe(200)
        expect(review.data.attribute_value.status).toBe("review")
        const removed = await api.delete(`/admin/attribute-values/${colors.Preto}`, admin)
        expect(removed.status).toBe(200)
      })
    })

    describe("widget das opções", () => {
      /** Gravado direto pelo módulo, sem hooks nem middlewares. */
      const legacyProduct = async () => {
        const [product] = await getContainer()
          .resolve(Modules.PRODUCT)
          .createProducts([
            {
              title: "[FICTÍCIO] Antiga",
              options: [
                { title: "Cor", values: ["Azul", "Branco"] },
                { title: "Tamanho", values: ["P"] },
              ],
              variants: ["Azul", "Branco"].map((cor) => ({
                title: cor,
                options: { Cor: cor, Tamanho: "P" },
              })),
            },
          ])
        const variant = (title: string) => product.variants.find((v) => v.title === title)!.id
        return { product, azul: variant("Azul"), branco: variant("Branco") }
      }

      const variantColor = async (productId: string, variantId: string) =>
        (await get(`/admin/products/${productId}/specs`)).variants.find(
          (v: any) => v.variant_id === variantId
        )?.spec?.color?.label ?? null

      it("aponta o valor fora da lista e troca pelo rótulo", async () => {
        const { product, azul, branco } = await legacyProduct()
        const url = `/admin/products/${product.id}/attribute-options`

        const before = await get(url)
        expect(before.options).toEqual([
          {
            option_id: expect.any(String),
            title: "Cor",
            kind: "color",
            values: [
              { id: expect.any(String), value: "Azul", valid: false, other_products: [] },
              { id: expect.any(String), value: "Branco", valid: true, other_products: [] },
            ],
          },
        ])
        expect(before.choices.color.map((c: any) => c.label).sort()).toEqual(["Branco", "Kraft", "Preto"])
        expect(before.choices.window_type).toEqual([{ id: colors["Com visor"], label: "Com visor" }])
        expect(before.locked_variants).toEqual({ [azul]: [], [branco]: ["color"] })

        const azulValue = before.options[0].values[0].id
        expectRefused(await post(url, { value_id: azulValue, label: "Azul petróleo" }))
        expect((await post(url, { value_id: "optval_nao_existe", label: "Preto" })).status).toBe(404)
        expect((await post(url, { value_id: azulValue, label: "branco" })).data.message).toBe(
          'A opção Cor já tem o valor "Branco".'
        )

        const swapped = await post(url, { value_id: azulValue, label: "preto" })
        expect(swapped.status).toBe(200)
        expect(swapped.data.options[0].values).toEqual([
          { id: expect.any(String), value: "Branco", valid: true, other_products: [] },
          { id: azulValue, value: "Preto", valid: true, other_products: [] },
        ])
        expect(swapped.data.locked_variants).toEqual({ [azul]: ["color"], [branco]: ["color"] })
        // A ficha é copiada na própria requisição.
        expect(await variantColor(product.id, azul)).toBe("Preto")
      })

      it("diz em que outros produtos o valor compartilhado também muda", async () => {
        // Opção global com valor antigo, ligada por id a cinco produtos.
        const option = await legacyOption("Cor", ["Azul", "Branco"])
        useProfile(offPath)
        const {
          result: [own, ...others],
        } = await createProductsWorkflow(getContainer()).run({
          input: {
            products: ["E", "A", "D", "B", "C"].map((letter) => ({
              title: `[FICTÍCIO] Caixa ${letter}`,
              options: [{ id: option.id }],
              variants: [{ title: "Azul", options: { Cor: "Azul" }, prices: [] }],
            })),
          },
        })
        useProfile(onPath)

        const { options } = await get(`/admin/products/${own.id}/attribute-options`)
        const azul = options[0].values.find((v: any) => v.value === "Azul")
        expect(azul.other_products).toEqual(
          ["A", "B", "C", "D"].map((letter) => ({
            id: others.find((p) => p.title === `[FICTÍCIO] Caixa ${letter}`)!.id,
            title: `[FICTÍCIO] Caixa ${letter}`,
          }))
        )
        expect(azul.other_products.map((p: any) => p.id)).not.toContain(own.id)

        const { product: alone } = (
          await post("/admin/products", productBody(["Preto"]))
        ).data
        const solo = await get(`/admin/products/${alone.id}/attribute-options`)
        expect(solo.options[0].values).toEqual([
          { id: expect.any(String), value: "Preto", valid: true, other_products: [] },
        ])
      })
    })
  },
})
