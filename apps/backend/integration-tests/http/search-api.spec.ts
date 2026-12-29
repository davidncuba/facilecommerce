import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules, ProductStatus } from "@medusajs/framework/utils"
import { createProductsWorkflow } from "@medusajs/medusa/core-flows"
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
  },
})
