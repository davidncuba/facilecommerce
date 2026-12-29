import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { loadStoreProfile } from "../../src/lib/store-profile"
import { setupWholesaleFixture } from "../helpers/wholesale"

jest.setTimeout(120_000)
const profile = loadStoreProfile(`${__dirname}/../../../../stores/yespack/profile.json`)

const TOO_MANY =
  "Muitos envios em pouco tempo. Tente de novo em alguns minutos."

const quote = {
  name: "  [FICTÍCIO] Maria  ",
  phone: "11 99999-0000",
  email: "maria@example.com",
  company: "[FICTÍCIO] Doces",
  purpose: "docinhos",
  approx_measure: "10 x 10 x 5 cm",
  quantity: 300,
  with_brand: true,
  desired_date: "2026-03-15",
  message: "[FICTÍCIO] Quero caixas com visor.",
}

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let fixture: Awaited<ReturnType<typeof setupWholesaleFixture>>
    let ipNumber = 0
    let ip: string

    beforeEach(async () => {
      fixture = await setupWholesaleFixture(getContainer(), profile)
      // O limitador em memória dura o processo todo: um IP por teste.
      ip = `203.0.113.${++ipNumber}`
    })

    const fail = (e: any) => e.response
    const send = (body: unknown, from = ip) =>
      api
        .post("/store/custom-quotes", body, {
          headers: {
            ...fixture.store.headers,
            "x-forwarded-for": `${from}, 10.0.0.1`,
          },
        })
        .catch(fail)
    const adminGet = (url: string) => api.get(url, fixture.admin).catch(fail)
    const adminPost = (url: string, body: unknown) =>
      api.post(url, body, fixture.admin).catch(fail)
    const list = async (query = "") =>
      (await adminGet(`/admin/custom-quotes${query}`)).data

    describe("POST /store/custom-quotes", () => {
      it("grava o pedido como novo e responde só ok", async () => {
        const res = await send(quote)
        expect(res.status).toBe(201)
        expect(res.data).toEqual({ ok: true })

        const data = await list()
        expect(data.count).toBe(1)
        expect(data.custom_quotes[0]).toMatchObject({
          ...quote,
          name: "[FICTÍCIO] Maria",
          desired_date: "2026-03-15T00:00:00.000Z",
          status: "novo",
        })
        expect(data.custom_quotes[0].created_at).toBeDefined()
      })

      it("aceita só os campos obrigatórios", async () => {
        const { name, phone, email, quantity } = quote
        const res = await send({ name, phone, email, quantity })
        expect(res.status).toBe(201)
        expect((await list()).custom_quotes[0]).toMatchObject({
          company: null,
          purpose: null,
          approx_measure: null,
          with_brand: null,
          desired_date: null,
          message: null,
        })
      })

      it("grava como null os opcionais enviados em branco", async () => {
        const res = await send({
          ...quote,
          company: "",
          purpose: "",
          approx_measure: "  ",
          desired_date: "",
          message: "",
        })
        expect(res.status).toBe(201)
        expect((await list()).custom_quotes[0]).toMatchObject({
          company: null,
          purpose: null,
          approx_measure: null,
          desired_date: null,
          message: null,
        })
      })

      it("finge sucesso e não grava quando o honeypot vem preenchido", async () => {
        const res = await send({ ...quote, website: "http://spam.example" })
        expect(res.status).toBe(201)
        expect(res.data).toEqual({ ok: true })
        expect((await list()).count).toBe(0)
      })

      it.each([
        ["quantity", { quantity: 0 }],
        ["email", { email: "x" }],
        ["phone", { phone: "123" }],
        ["ISO date", { desired_date: "15/03/2026" }],
        ["status", { status: "fechado" }],
      ])("recusa %s inválido com 400", async (expected, override) => {
        const res = await send({ ...quote, ...override })
        expect(res.status).toBe(400)
        expect(res.data.message).toContain(expected)
        expect((await list()).count).toBe(0)
      })

      it("recusa o 6º envio do mesmo IP com 429", async () => {
        for (let i = 0; i < 5; i++) {
          expect((await send(quote)).status).toBe(201)
        }
        const res = await send(quote)
        expect(res.status).toBe(429)
        expect(res.data).toEqual({ message: TOO_MANY })
        expect((await list()).count).toBe(5)
        expect((await send(quote, "198.51.100.1")).status).toBe(201)
      })

      it("exige a chave publicável", async () => {
        const res = await api.post("/store/custom-quotes", quote).catch(fail)
        expect(res.status).toBe(400)
        expect(res.data.message).toMatch(/publishable/i)
      })
    })

    describe("admin", () => {
      it("lista do mais novo ao mais antigo, filtrando e paginando", async () => {
        await send({ ...quote, name: "Primeiro" })
        await send({ ...quote, name: "Segundo" })

        const data = await list()
        expect(data).toMatchObject({ count: 2, limit: 20, offset: 0 })
        expect(data.custom_quotes.map((q: any) => q.name)).toEqual([
          "Segundo",
          "Primeiro",
        ])

        const page = await list("?limit=1&offset=1")
        expect(page).toMatchObject({ count: 2, limit: 1, offset: 1 })
        expect(page.custom_quotes[0].name).toBe("Primeiro")

        await adminPost(`/admin/custom-quotes/${data.custom_quotes[0].id}`, {
          status: "fechado",
        })
        const closed = await list("?status=fechado")
        expect(closed.count).toBe(1)
        expect(closed.custom_quotes[0].name).toBe("Segundo")
      })

      it("mostra um pedido e muda o status", async () => {
        await send(quote)
        const [{ id }] = (await list()).custom_quotes

        const res = await adminPost(`/admin/custom-quotes/${id}`, {
          status: "em_contato",
        })
        expect(res.status).toBe(200)
        expect(res.data.custom_quote.status).toBe("em_contato")

        const shown = await adminGet(`/admin/custom-quotes/${id}`)
        expect(shown.data.custom_quote).toMatchObject({
          id,
          status: "em_contato",
          message: quote.message,
        })
      })

      it("recusa status inválido e outros campos", async () => {
        await send(quote)
        const [{ id }] = (await list()).custom_quotes
        const url = `/admin/custom-quotes/${id}`

        expect((await adminPost(url, { status: "outro" })).status).toBe(400)
        expect(
          (await adminPost(url, { status: "novo", name: "x" })).status
        ).toBe(400)
        expect((await adminGet("/admin/custom-quotes?status=x")).status).toBe(400)
      })

      it("responde 404 para pedido que não existe", async () => {
        const url = "/admin/custom-quotes/cquote_nada"
        expect((await adminGet(url)).status).toBe(404)
        expect((await adminPost(url, { status: "novo" })).status).toBe(404)
      })

      it("exige login", async () => {
        const res = await api.get("/admin/custom-quotes").catch(fail)
        expect(res.status).toBe(401)
      })
    })
  },
})
