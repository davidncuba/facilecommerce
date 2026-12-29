// @vitest-environment node
import { NextRequest } from "next/server"
import { describe, expect, it } from "vitest"

import { middleware } from "../middleware"

const run = (path: string) =>
  middleware(new NextRequest(new URL(path, "http://loja.test")))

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
