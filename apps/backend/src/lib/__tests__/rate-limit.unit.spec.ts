import { hitRateLimit } from "../rate-limit"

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
