// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest"

const requestHeaders = vi.fn()

vi.mock("next/headers", () => ({
  headers: () => requestHeaders(),
}))

const { backendHeaders } = await import("../backend-headers")
const { clientIp } = await import("../client-ip")

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("backendHeaders", () => {
  it("com segredo e IP, manda os dois cabeçalhos", () => {
    vi.stubEnv("STORE_SERVER_SECRET", "s")

    expect(backendHeaders("203.0.113.9")).toEqual({
      "x-facile-client-ip": "203.0.113.9",
      "x-facile-store-secret": "s",
    })
  })

  it("sem segredo, não manda nada", () => {
    vi.stubEnv("STORE_SERVER_SECRET", "")

    expect(backendHeaders("203.0.113.9")).toEqual({})
  })

  it("sem IP, não manda nada", () => {
    vi.stubEnv("STORE_SERVER_SECRET", "s")

    expect(backendHeaders(null)).toEqual({})
  })
})

describe("clientIp", () => {
  const from = (incoming: Record<string, string>) => {
    requestHeaders.mockResolvedValue(new Headers(incoming))
    return clientIp()
  }

  const forwarded = {
    "x-forwarded-for": "198.51.100.7, 10.0.0.1",
    "x-real-ip": "192.0.2.4",
  }

  it("prefere o cf-connecting-ip", async () => {
    await expect(
      from({ ...forwarded, "cf-connecting-ip": "203.0.113.9" })
    ).resolves.toBe("203.0.113.9")
  })

  it("depois, o primeiro x-forwarded-for e o x-real-ip", async () => {
    await expect(from(forwarded)).resolves.toBe("198.51.100.7")
    await expect(from({ "x-real-ip": "192.0.2.4" })).resolves.toBe("192.0.2.4")
    await expect(from({})).resolves.toBeNull()
  })
})
