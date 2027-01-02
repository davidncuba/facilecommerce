import type { MedusaRequest } from "@medusajs/framework/http"
import { logger } from "@medusajs/framework/logger"
import { MedusaError } from "@medusajs/framework/utils"
import Redis from "ioredis"
import { timingSafeEqual } from "node:crypto"
import { validateEnv } from "./config/env"
import { describeExternalError } from "./log/safe-error"

type Options = { limit: number; windowSeconds: number }

const memory = new Map<string, { count: number; expiresAt: number }>()
/** Acima disso, as janelas vencidas são varridas antes de contar. */
const MEMORY_SWEEP_SIZE = 10_000

/** Intervalo mínimo entre dois avisos de erro de conexão. */
const CONNECTION_WARNING_INTERVAL_MS = 60_000

let redis: Redis | undefined
let lastConnectionWarning: number | undefined

function connect(url: string) {
  const client = new Redis(url, {
    maxRetriesPerRequest: 1,
    // Um Redis que não responde não pode segurar o envio.
    commandTimeout: 2000,
  })
  // Sem um ouvinte, o ioredis imprime cada falha como evento não tratado.
  client.on("error", (error: Error) => {
    const now = Date.now()
    if (
      lastConnectionWarning === undefined ||
      now - lastConnectionWarning >= CONNECTION_WARNING_INTERVAL_MS
    ) {
      lastConnectionWarning = now
      logger.warn(`Limite de envios: erro no Redis: ${describeExternalError(error)}`)
    }
  })
  return client
}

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
  redis ??= connect(url)
  // SET NX cria a chave já com prazo e o INCR não mexe nele: a janela conta do
  // primeiro envio. Na mesma transação, a chave nunca fica sem expiração. Não
  // usa EXPIRE NX, que só existe a partir do Redis 7.
  const results = await redis
    .multi()
    .set(key, 0, "EX", windowSeconds, "NX")
    .incr(key)
    .exec()
  if (!results) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "transação abortada"
    )
  }
  const failed = results.find(([error]) => error)
  if (failed) {
    throw failed[0]
  }
  return results[1][1] as number
}

const header = (req: MedusaRequest, name: string) =>
  [req.headers[name]].flat()[0]

function fromStore(req: MedusaRequest) {
  const { storeServerSecret } = validateEnv(process.env)
  const received = header(req, "x-facile-store-secret")
  if (!storeServerSecret || !received) {
    return false
  }
  const expected = Buffer.from(storeServerSecret)
  const actual = Buffer.from(received)
  // O timingSafeEqual lança com tamanhos diferentes.
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

/**
 * A loja chama pelo servidor e informa o IP do cliente em
 * `x-facile-client-ip`, que só vale com o `STORE_SERVER_SECRET` no
 * `x-facile-store-secret`. Sem ele, conta o primeiro `x-forwarded-for`: em
 * produção o Caddy grava ali o IP que a Cloudflare viu.
 */
export const clientIp = (req: MedusaRequest) =>
  (fromStore(req) && header(req, "x-facile-client-ip")?.trim()) ||
  header(req, "x-forwarded-for")?.split(",")[0].trim() ||
  req.ip

/**
 * Conta um uso de `key` e devolve `true` quando ele passa do limite da janela.
 * Usa o Redis quando há `REDIS_URL` e a memória do processo quando não há (dev
 * e testes). Se o Redis falhar, libera o uso: perder um pedido custa mais que
 * deixar passar spam.
 */
export async function hitRateLimit(
  key: string,
  { limit, windowSeconds }: Options
): Promise<boolean> {
  const { redisUrl } = validateEnv(process.env)
  if (!redisUrl) {
    return countInMemory(key, windowSeconds) > limit
  }
  try {
    return (await countInRedis(redisUrl, key, windowSeconds)) > limit
  } catch (error) {
    // Sem a chave nem o IP no log.
    logger.warn(
      `Limite de envios ignorado por erro no Redis: ${describeExternalError(error)}`
    )
    return false
  }
}
