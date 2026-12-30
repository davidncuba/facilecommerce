// @vitest-environment node
import { NextRequest } from "next/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { config, middleware } from "../middleware"

const run = (path: string, headers?: Record<string, string>) =>
  middleware(
    new NextRequest(new URL(path, "http://loja.test"), { headers })
  )

describe("middleware", () => {
  it("/checkout fica sem país", async () => {
    const response = await run("/checkout")

    expect(response.headers.get("location")).toBeNull()
  })

  it("pedido e conta do starter vão para as rotas novas (308)", async () => {
    for (const [path, to] of [
      ["/br/order/order_1/confirmed", "/pedido/order_1/confirmado"],
      ["/order/order_1/confirmed", "/pedido/order_1/confirmado"],
      ["/br/account", "/"],
      ["/br/account/orders", "/"],
    ]) {
      const response = await run(path)

      expect(response.status).toBe(308)
      expect(new URL(response.headers.get("location") ?? "").pathname).toBe(to)
    }
  })

  it("não põe mais o país nas rotas do starter", async () => {
    const response = await run("/order/order_1/transfer/tok")

    expect(response.headers.get("location")).toBeNull()
  })
})

describe("middleware: cabeçalho de origem", () => {
  beforeEach(() => {
    vi.stubEnv("ORIGIN_AUTH_SECRET", "o")
  })
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it.each([
    ["sem o cabeçalho", "/checkout", undefined],
    ["com o valor errado", "/checkout", { "x-facile-origin-auth": "x" }],
    ["com outro tamanho", "/checkout", { "x-facile-origin-auth": "oo" }],
    ["em arquivo", "/robots.txt", undefined],
    ["em rota antiga", "/br/account", undefined],
  ])("%s, responde 403", async (_, path, headers) => {
    const response = await run(path, headers)

    expect(response.status).toBe(403)
    await expect(response.text()).resolves.toBe("Forbidden")
  })

  it("com o valor certo, segue o fluxo atual", async () => {
    const headers = { "x-facile-origin-auth": "o" }

    const page = await run("/checkout", headers)
    expect(page.status).toBe(200)
    expect(page.cookies.get("_medusa_cache_id")).toBeDefined()

    const legacy = await run("/br/account", headers)
    expect(legacy.status).toBe(308)
  })

  it("sem ORIGIN_AUTH_SECRET, não confere", async () => {
    vi.stubEnv("ORIGIN_AUTH_SECRET", "")

    const response = await run("/checkout")

    expect(response.status).toBe(200)
  })

  it("arquivos do Next ficam fora do matcher", () => {
    const matcher = new RegExp(`^${config.matcher[0]}$`)

    expect(matcher.test("/checkout")).toBe(true)
    expect(matcher.test("/_next/static/chunks/main.js")).toBe(false)
    expect(matcher.test("/_next/image")).toBe(false)
  })
})
