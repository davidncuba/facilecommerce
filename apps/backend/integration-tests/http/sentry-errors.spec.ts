import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import * as Sentry from "@sentry/node"
import { initSentry } from "../../src/lib/observability/sentry"
import { seedStore } from "../../src/lib/seed/seed-store"
import { loadStoreProfile } from "../../src/lib/store-profile"

jest.setTimeout(120_000)
const profile = loadStoreProfile(`${__dirname}/../../../../stores/yespack/profile.json`)

// Transporte falso: o envelope fica na memória e nada sai para o sentry.io.
const sent: Record<string, any>[] = []
const fakeTransport = (options: Parameters<typeof Sentry.createTransport>[0]) =>
  Sentry.createTransport(options, async (request) => {
    const body =
      typeof request.body === "string"
        ? request.body
        : new TextDecoder().decode(request.body)
    const lines = body.split("\n")
    lines.forEach((line, i) => {
      if (line.startsWith("{") && JSON.parse(line).type === "event") {
        sent.push(JSON.parse(lines[i + 1]))
      }
    })
    return { statusCode: 200 }
  })

const TOKEN = "a1B2c3D4e5F6g7H8i9J0k1L2m3N4"

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let store: { headers: Record<string, string> }
    let graph: jest.SpyInstance

    beforeAll(() => {
      initSentry(
        { dsn: "https://public@sentry.invalid/1", environment: "test" },
        { transport: fakeTransport }
      )
    })

    afterAll(async () => {
      await Sentry.close(2000)
    })

    beforeEach(async () => {
      sent.length = 0
      const seeded = await seedStore(getContainer(), profile)
      store = {
        headers: {
          "x-publishable-api-key": seeded.publishableKey,
          authorization: `Bearer ${TOKEN}`,
          cookie: "connect.sid=sessao-do-comprador",
        },
      }
    })

    afterEach(() => graph?.mockRestore())

    const failWith = (error: Error) => {
      const query = getContainer().resolve(ContainerRegistrationKeys.QUERY)
      graph = jest.spyOn(query, "graph").mockRejectedValueOnce(error)
    }

    it("manda ao Sentry o erro 500, já sem dados pessoais", async () => {
      failWith(new Error("Falha para joao@ex.com CPF 123.456.789-09"))

      const res = await api
        .get(`/store/attribute-values?token=${TOKEN}&email=joao@ex.com`, store)
        .catch((e: any) => e.response)
      expect(res.status).toBe(500)
      await Sentry.flush(2000)

      expect(sent).toHaveLength(1)
      const [event] = sent
      expect(event.environment).toBe("test")
      expect(event.exception.values[0].value).toBe("Falha para [removido] CPF [removido]")
      const text = JSON.stringify(event)
      for (const value of [
        "joao@ex.com",
        "123.456.789-09",
        TOKEN,
        "sessao-do-comprador",
      ]) {
        expect(text).not.toContain(value)
      }
      expect(event.user).toBeUndefined()
      expect(event.request?.headers).toBeUndefined()
      expect(event.request?.cookies).toBeUndefined()
      expect(event.request?.query_string).toBeUndefined()
    })

    it("não manda o erro de cliente (4xx)", async () => {
      failWith(new MedusaError(MedusaError.Types.NOT_FOUND, "Não achei"))

      const res = await api
        .get("/store/attribute-values", store)
        .catch((e: any) => e.response)
      expect(res.status).toBe(404)
      await Sentry.flush(2000)

      expect(sent).toHaveLength(0)
    })
  },
})
