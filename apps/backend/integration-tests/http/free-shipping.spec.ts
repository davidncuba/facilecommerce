import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { generateJwtToken, Modules } from "@medusajs/framework/utils"
import { FREE_SHIPPING_MODULE } from "../../src/modules/free-shipping"
import FreeShippingModuleService from "../../src/modules/free-shipping/service"

jest.setTimeout(120_000)

const EMPTY = {
  enabled: false,
  min_subtotal: null,
  starts_on: null,
  ends_on: null,
  states: [],
}

const FULL = {
  enabled: true,
  min_subtotal: 299.9,
  starts_on: "2026-12-01",
  ends_on: "2026-12-31",
  states: ["SP", "RJ"],
}

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let admin: { headers: { authorization: string } }

    beforeEach(async () => {
      const user = await getContainer()
        .resolve(Modules.USER)
        .createUsers({ email: "admin@example.com" })
      const token = generateJwtToken(
        { actor_id: user.id, actor_type: "user" },
        { secret: process.env.JWT_SECRET, expiresIn: "1d" }
      )
      admin = { headers: { authorization: `Bearer ${token}` } }
    })

    const service = () =>
      getContainer().resolve<FreeShippingModuleService>(FREE_SHIPPING_MODULE)
    const get = () => api.get("/admin/free-shipping", admin)
    const post = (body: unknown) =>
      api
        .post("/admin/free-shipping", body, admin)
        .catch((e: any) => e.response)

    describe("/admin/free-shipping", () => {
      it("sem registro, devolve a regra desligada e vazia", async () => {
        const res = await get()
        expect(res.status).toBe(200)
        expect(res.data).toEqual({ rule: EMPTY })
        expect(await service().retrieveRule()).toBeNull()
      })

      it("salva, devolve e atualiza o mesmo registro", async () => {
        const saved = await post(FULL)
        expect(saved.status).toBe(200)
        expect(saved.data).toEqual({ rule: FULL })
        expect((await get()).data).toEqual({ rule: FULL })
        expect(await service().retrieveRule()).toEqual(FULL)

        // Limpar os campos opcionais grava nulos e lista vazia.
        const cleared = await post({ ...EMPTY, enabled: true })
        expect(cleared.data).toEqual({ rule: { ...EMPTY, enabled: true } })
        expect(await service().listFreeShippingRules()).toHaveLength(1)
      })

      it("gravações simultâneas deixam um registro só", async () => {
        const results = await Promise.all([post(FULL), post(FULL)])
        expect(results.map((r) => r.status)).toEqual([200, 200])
        expect(await service().listFreeShippingRules()).toHaveLength(1)
      })

      it.each([
        ["UF inválida", { states: ["XX"] }],
        ["mínimo negativo", { min_subtotal: -1 }],
        ["fim antes do início", { ends_on: "2026-11-30" }],
        ["data inexistente", { ends_on: "2027-02-30" }],
        ["data fora do formato", { starts_on: "01/12/2026" }],
      ])("recusa %s com 400", async (_, change) => {
        const res = await post({ ...FULL, ...change })
        expect(res.status).toBe(400)
        expect(await service().retrieveRule()).toBeNull()
      })

      it("sem autenticação, responde 401", async () => {
        const noAuth = (e: any) => e.response
        const read = await api.get("/admin/free-shipping").catch(noAuth)
        const write = await api
          .post("/admin/free-shipping", FULL)
          .catch(noAuth)
        expect([read.status, write.status]).toEqual([401, 401])
      })
    })
  },
})
