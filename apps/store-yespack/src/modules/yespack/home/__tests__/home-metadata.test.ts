import { beforeEach, describe, expect, it, vi } from "vitest"

const isWholesaleEnabled = vi.fn()

vi.mock("server-only", () => ({}))
vi.mock("@lib/yespack/wholesale", () => ({
  isWholesaleEnabled: () => isWholesaleEnabled(),
}))
vi.mock("@modules/yespack/home/load-home", () => ({ loadHome: vi.fn() }))

import { generateMetadata } from "../../../../app/(loja)/page"

describe("metadata da home", () => {
  beforeEach(() => isWholesaleEnabled.mockReset())

  it("fala de atacado com a flag ligada", async () => {
    isWholesaleEnabled.mockResolvedValue(true)

    expect((await generateMetadata()).description).toMatch(/atacado/i)
  })

  it("não fala de atacado nem de preço de fábrica com a flag desligada", async () => {
    isWholesaleEnabled.mockResolvedValue(false)

    const { description } = await generateMetadata()
    expect(description).not.toMatch(/atacado/i)
    expect(description).not.toMatch(/preço de fábrica/i)
  })
})
