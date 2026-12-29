import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { generateJwtToken, Modules } from "@medusajs/framework/utils"
import { seedStore } from "../../src/lib/seed/seed-store"
import { loadStoreProfile } from "../../src/lib/store-profile"

jest.setTimeout(120_000)
const profile = loadStoreProfile(`${__dirname}/../../../../stores/yespack/profile.json`)

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let admin: { headers: Record<string, string> }
    let store: { headers: Record<string, string> }

    beforeEach(async () => {
      const container = getContainer()
      const seeded = await seedStore(container, profile)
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

    const createAttribute = async (kind: string, label: string, status?: string) => {
      const res = await api.post("/admin/attribute-values", { kind, label, status }, admin)
      expect(res.status).toBe(200)
      return res.data.attribute_value
    }

    describe("GET /store/attribute-values", () => {
      it("lista só os ativos, com tipo, slug e rótulo", async () => {
        await createAttribute("material", "Kraft")
        await createAttribute("color", "Branca [FICTÍCIO]")
        await createAttribute("window_type", "Com visor", "review")

        const res = await api.get("/store/attribute-values", store)

        expect(res.status).toBe(200)
        const values = [...res.data.attribute_values].sort((a: any, b: any) =>
          a.slug.localeCompare(b.slug)
        )
        expect(values).toEqual([
          { kind: "color", slug: "branca-[ficticio]", label: "Branca [FICTÍCIO]" },
          { kind: "material", slug: "kraft", label: "Kraft" },
        ])
      })

      it("exige a chave publicável", async () => {
        const res = await api
          .get("/store/attribute-values")
          .catch((e: any) => e.response)

        expect(res.status).toBe(400)
      })
    })
  },
})
