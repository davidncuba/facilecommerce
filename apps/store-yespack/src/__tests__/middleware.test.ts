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

  it("pedido e conta do starter ainda ganham o país", async () => {
    for (const [path, to] of [
      ["/order/order_1/confirmed", "/br/order/order_1/confirmed"],
      ["/account", "/br/account"],
    ]) {
      const response = await run(path)

      expect(response.status).toBe(307)
      expect(new URL(response.headers.get("location") ?? "").pathname).toBe(to)
    }
  })
})
