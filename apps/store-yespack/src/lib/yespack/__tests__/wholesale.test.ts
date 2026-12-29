import { beforeEach, describe, expect, it, vi } from "vitest"

const fetch = vi.fn()

vi.mock("@lib/config", () => ({
  sdk: { client: { fetch: (...args: unknown[]) => fetch(...args) } },
}))

import { isWholesaleEnabled } from "../wholesale"

describe("isWholesaleEnabled", () => {
  beforeEach(() => {
    fetch.mockReset()
  })

  it("é true quando o backend traz ao menos uma faixa", async () => {
    fetch.mockResolvedValue({
      tiers: [{ min_quantity: 50, max_quantity: null, discount_percent: 10 }],
    })

    await expect(isWholesaleEnabled()).resolves.toBe(true)
    expect(fetch).toHaveBeenCalledWith(
      "/store/wholesale/tiers",
      expect.anything()
    )
  })

  it("é false com a flag desligada (lista vazia)", async () => {
    fetch.mockResolvedValue({ tiers: [] })

    await expect(isWholesaleEnabled()).resolves.toBe(false)
  })

  it("é false quando a API falha", async () => {
    fetch.mockRejectedValue(new Error("offline"))

    await expect(isWholesaleEnabled()).resolves.toBe(false)
  })
})
