import Redis from "ioredis"

type Options = { limit: number; windowSeconds: number }

const memory = new Map<string, { count: number; expiresAt: number }>()
/** Acima disso, as janelas vencidas são varridas antes de contar. */
const MEMORY_SWEEP_SIZE = 10_000

let redis: Redis | undefined

function countInMemory(key: string, windowSeconds: number) {
  const now = Date.now()
  if (memory.size >= MEMORY_SWEEP_SIZE) {
    for (const [stored, { expiresAt }] of memory) {
      if (expiresAt <= now) {
        memory.delete(stored)
      }
    }
  }
  const current = memory.get(key)
  if (current && current.expiresAt > now) {
    return ++current.count
  }
  memory.set(key, { count: 1, expiresAt: now + windowSeconds * 1000 })
  return 1
}

async function countInRedis(url: string, key: string, windowSeconds: number) {
  redis ??= new Redis(url, { maxRetriesPerRequest: 1 })
  // NX: a janela conta do primeiro envio. Na mesma transação do INCR, a chave
  // nunca fica sem expiração.
  const results = await redis
    .multi()
    .incr(key)
    .expire(key, windowSeconds, "NX")
    .exec()
  const [error, count] = results![0]
  if (error) {
    throw error
  }
  return count as number
}

/**
 * Conta um uso de `key` e devolve `true` quando ele passa do limite da janela.
 * Usa o Redis quando há `REDIS_URL` e a memória do processo quando não há (dev
 * e testes).
 */
export async function hitRateLimit(
  key: string,
  { limit, windowSeconds }: Options
): Promise<boolean> {
  const url = process.env.REDIS_URL?.trim()
  const count = url
    ? await countInRedis(url, key, windowSeconds)
    : countInMemory(key, windowSeconds)
  return count > limit
}
