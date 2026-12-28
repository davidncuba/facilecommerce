import { assertDemoSeedAllowed } from "../seed/assert-demo-seed-allowed"

describe("assertDemoSeedAllowed", () => {
  it.each(["development", "test"] as const)("permite em %s", (nodeEnv) => {
    expect(() => assertDemoSeedAllowed(nodeEnv)).not.toThrow()
  })
  it("recusa em produção", () => {
    expect(() => assertDemoSeedAllowed("production")).toThrow(/NODE_ENV=production/)
  })
})
