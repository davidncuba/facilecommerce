import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { seedStore } from "../../src/lib/seed/seed-store"
import { loadStoreProfile } from "../../src/lib/store-profile"

jest.setTimeout(120_000)
const profile = loadStoreProfile(`${__dirname}/../../../../stores/yespack/profile.json`)

const NOT_FOUND = "CEP não encontrado. Confira o número ou preencha o endereço."

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let key: string
    let fetchStub: jest.SpyInstance
    // Os serviços simulados: nenhum teste chama ViaCEP ou BrasilAPI.
    let viaCep: { status: number; body: unknown }
    let brasilApi: { status: number; body: unknown }
    let ipNumber = 0
    let ip: string

    beforeEach(async () => {
      const seeded = await seedStore(getContainer(), profile)
      key = seeded.publishableKey
      ip = `198.51.100.${++ipNumber}`
      viaCep = {
        status: 200,
        body: {
          logradouro: "Avenida Paulista",
          bairro: "Bela Vista",
          localidade: "São Paulo",
          uf: "SP",
          ibge: "3550308",
        },
      }
      brasilApi = { status: 500, body: {} }
      fetchStub = jest.spyOn(global, "fetch").mockImplementation(async (url) => {
        const { status, body } = String(url).includes("viacep.com.br")
          ? viaCep
          : brasilApi
        return new Response(JSON.stringify(body), { status })
      })
    })

    afterEach(() => {
      fetchStub.mockRestore()
    })

    const get = (cep: string, headers?: Record<string, string>) =>
      api
        .get(`/store/cep/${cep}`, {
          headers: headers ?? {
            "x-publishable-api-key": key,
            "x-forwarded-for": `${ip}, 10.0.0.1`,
          },
        })
        .catch((e: any) => e.response)

    describe("GET /store/cep/:cep", () => {
      it("exige a chave publicável", async () => {
        const res = await get("01310100", {})

        expect(res.status).toBe(400)
        expect(fetchStub).not.toHaveBeenCalled()
      })

      // O cache é do processo: cada teste usa um CEP diferente.
      it.each([
        ["01310-100", "01310100"],
        ["01310200", "01310200"],
        ["01.310-930", "01310930"],
      ])("aceita %s", async (sent, postalCode) => {
        const res = await get(sent)

        expect(res.status).toBe(200)
        expect(res.data).toEqual({
          cep: {
            postal_code: postalCode,
            street: "Avenida Paulista",
            neighborhood: "Bela Vista",
            city: "São Paulo",
            state: "SP",
            ibge_code: "3550308",
          },
        })
      })

      it.each(["0131010", "013101000", "0131010a"])(
        "recusa %s com 400",
        async (cep) => {
          const res = await get(cep)

          expect(res.status).toBe(400)
          expect(fetchStub).not.toHaveBeenCalled()
        }
      )

      it("responde 404 quando o CEP não existe", async () => {
        viaCep = { status: 200, body: { erro: "true" } }

        const res = await get("99999999")

        expect(res.status).toBe(404)
        expect(res.data).toEqual({ message: NOT_FOUND })
      })

      it("responde 503 quando os dois serviços falham", async () => {
        viaCep = { status: 500, body: {} }

        const res = await get("88888888")

        expect(res.status).toBe(503)
        expect(res.data).toEqual({ message: "Consulta de CEP indisponível." })
      })

      it("recusa a 31ª consulta do mesmo IP com 429", async () => {
        for (let i = 0; i < 30; i++) {
          expect((await get("01310100")).status).toBe(200)
        }

        expect((await get("01310100")).status).toBe(429)
      })
    })
  },
})
