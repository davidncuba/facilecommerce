import { logger } from "@medusajs/framework/logger"
import { hitRateLimit } from "../rate-limit"

jest.mock("@medusajs/framework/logger", () => ({
  logger: { warn: jest.fn() },
}))

/** Redis falso: o bastante de SET NX EX, INCR, EXPIRE e MULTI. */
jest.mock("ioredis", () => {
  const store = new Map<string, { value: number; expiresAt?: number }>()
  const control: {
    failing?: string
    onError?: (error: Error) => void
  } = {}

  const live = (key: string) => {
    const entry = store.get(key)
    if (entry?.expiresAt !== undefined && entry.expiresAt <= Date.now()) {
      store.delete(key)
      return undefined
    }
    return entry
  }

  const commands: Record<string, (...args: any[]) => unknown> = {
    set: (key: string, value: number, _ex: "EX", seconds: number) => {
      if (live(key)) {
        return null
      }
      store.set(key, { value, expiresAt: Date.now() + seconds * 1000 })
      return "OK"
    },
    incr: (key: string) => {
      const entry = live(key) ?? { value: 0 }
      entry.value++
      store.set(key, entry)
      return entry.value
    },
  }

  class FakeRedis {
    static control = control
    static store = store
    on(_event: string, handler: (error: Error) => void) {
      control.onError = handler
      return this
    }
    multi() {
      const queue: [string, unknown[]][] = []
      const chain: any = {
        exec: async () =>
          queue.map(([name, args]) =>
            control.failing === name
              ? [new Error(`ERR ${name}`), null]
              : [null, commands[name](...args)]
          ),
      }
      for (const name of Object.keys(commands)) {
        chain[name] = (...args: unknown[]) => {
          queue.push([name, args])
          return chain
        }
      }
      return chain
    }
  }

  return { __esModule: true, default: FakeRedis }
})

const fake = jest.requireMock("ioredis").default
const warn = logger.warn as jest.Mock
const opts = { limit: 2, windowSeconds: 600 }

describe("hitRateLimit no Redis", () => {
  const previousUrl = process.env.REDIS_URL

  beforeAll(() => {
    process.env.REDIS_URL = "redis://redis.invalid:6379"
  })
  afterAll(() => {
    process.env.REDIS_URL = previousUrl
  })
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date("2026-01-01T12:00:00Z") })
    fake.store.clear()
    fake.control.failing = undefined
    warn.mockClear()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it("dá prazo à chave no primeiro envio e não o renova depois", async () => {
    const start = Date.now()
    expect(await hitRateLimit("a", opts)).toBe(false)
    expect(fake.store.get("a").expiresAt).toBe(start + 600_000)

    jest.advanceTimersByTime(300_000)
    expect(await hitRateLimit("a", opts)).toBe(false)
    expect(await hitRateLimit("a", opts)).toBe(true)
    expect(fake.store.get("a").expiresAt).toBe(start + 600_000)

    jest.advanceTimersByTime(300_000)
    expect(await hitRateLimit("a", opts)).toBe(false)
  })

  it.each(["set", "incr"])(
    "libera o envio e avisa quando o %s falha",
    async (command) => {
      fake.store.set("rl:203.0.113.9", { value: 99 })
      fake.control.failing = command

      expect(await hitRateLimit("rl:203.0.113.9", opts)).toBe(false)
      expect(warn).toHaveBeenCalledTimes(1)
      // Só o nome do erro: a mensagem crua do Redis fica de fora.
      expect(warn.mock.calls[0][0]).toBe("Limite de envios ignorado por erro no Redis: Error")
      expect(warn.mock.calls[0][0]).not.toContain(`ERR ${command}`)
      expect(warn.mock.calls[0][0]).not.toContain("203.0.113.9")
    }
  )

  it("registra os erros de conexão no máximo uma vez por minuto", async () => {
    await hitRateLimit("b", opts)
    const emit = () => fake.control.onError(new Error("ECONNREFUSED"))

    emit()
    emit()
    expect(warn).toHaveBeenCalledTimes(1)

    jest.advanceTimersByTime(60_000)
    emit()
    expect(warn).toHaveBeenCalledTimes(2)
  })
})
