import type { MedusaRequest } from "@medusajs/framework/http"
import { clientIp, hitRateLimit } from "../rate-limit"

const opts = { limit: 5, windowSeconds: 600 }

const hit = async (key: string, times: number) => {
  const results: boolean[] = []
  for (let i = 0; i < times; i++) {
    results.push(await hitRateLimit(key, opts))
  }
  return results
}

describe("hitRateLimit em memória", () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date("2026-01-01T12:00:00Z") })
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it("libera até o limite e bloqueia a partir da seguinte", async () => {
    expect(await hit("a", 6)).toEqual([false, false, false, false, false, true])
  })

  it("conta cada chave separadamente", async () => {
    await hit("b", 6)
    expect(await hitRateLimit("c", opts)).toBe(false)
  })

  it("zera depois da janela, contada a partir do primeiro envio", async () => {
    await hit("d", 3)
    jest.advanceTimersByTime(300_000)
    await hit("d", 3)
    jest.advanceTimersByTime(299_999)
    expect(await hitRateLimit("d", opts)).toBe(true)
    jest.advanceTimersByTime(1)
    expect(await hitRateLimit("d", opts)).toBe(false)
  })
})

describe("clientIp", () => {
  const original = process.env.STORE_SERVER_SECRET
  beforeEach(() => {
    process.env.STORE_SERVER_SECRET = "s"
  })
  afterAll(() => {
    if (original === undefined) {
      delete process.env.STORE_SERVER_SECRET
    } else {
      process.env.STORE_SERVER_SECRET = original
    }
  })

  const request = (headers: Record<string, string>) =>
    ({ headers, ip: "192.0.2.1" }) as unknown as MedusaRequest

  const forwarded = { "x-forwarded-for": "198.51.100.7, 10.0.0.1" }
  const fromStore = {
    ...forwarded,
    "x-facile-client-ip": "203.0.113.9",
  }

  it("com o segredo certo, usa o IP informado pela loja", () => {
    const headers = { ...fromStore, "x-facile-store-secret": "s" }
    expect(clientIp(request(headers))).toBe("203.0.113.9")
  })

  it.each([
    ["errado, do mesmo tamanho", { "x-facile-store-secret": "x" }],
    ["errado, de outro tamanho", { "x-facile-store-secret": "segredo" }],
    ["ausente", {}],
  ])("com o segredo %s, usa o x-forwarded-for", (_, secret) => {
    expect(clientIp(request({ ...fromStore, ...secret }))).toBe("198.51.100.7")
  })

  it("sem cabeçalho nenhum, usa req.ip", () => {
    expect(clientIp(request({}))).toBe("192.0.2.1")
  })

  it("sem STORE_SERVER_SECRET configurado, ignora o IP informado", () => {
    delete process.env.STORE_SERVER_SECRET
    const headers = { ...fromStore, "x-facile-store-secret": "s" }
    expect(clientIp(request(headers))).toBe("198.51.100.7")
  })
})
