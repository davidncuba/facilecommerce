import { randomUUID } from "crypto"
import { setTimeout as sleep } from "timers/promises"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import type { RecalculateWholesalePricesInput } from "./plan-wholesale-prices"

const LOCK_TIMEOUT_MS = 60_000
const LOCK_TTL_S = 120
const LOCK_RETRY_MS = 200

export type WholesaleLock = { keys: string[]; ownerId: string }

export const wholesaleLockKey = (variantId: string) => `wholesale:${variantId}`

/**
 * As variantes da execução, em ordem. Sem `variant_ids`, são todas: a
 * execução completa trava cada variante, como uma execução por variante.
 */
export const resolveWholesaleTargetsStep = createStep(
  "resolve-wholesale-targets",
  async (input: RecalculateWholesalePricesInput, { container }) => {
    if (input.variant_ids) {
      return new StepResponse([...new Set(input.variant_ids)].sort())
    }
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({ entity: "product_variant", fields: ["id"] })
    return new StepResponse(data.map((variant) => variant.id).sort())
  }
)

/**
 * Trava uma chave por variante (`wholesale:<variant_id>`), com dono único por
 * execução. Execuções de variantes diferentes correm em paralelo; as que se
 * cruzam esperam. Se uma tentativa pega só parte das chaves, devolve essas
 * antes de tentar de novo: ninguém segura chave enquanto espera outra, então
 * duas execuções com conjuntos cruzados não se travam mutuamente.
 */
export const acquireWholesaleLocksStep = createStep(
  "acquire-wholesale-locks",
  async (variantIds: string[], { container }) => {
    const lock: WholesaleLock = {
      keys: variantIds.map(wholesaleLockKey),
      ownerId: `wholesale-recalculate:${randomUUID()}`,
    }
    if (!lock.keys.length) {
      return new StepResponse(lock, lock)
    }

    const locking = container.resolve(Modules.LOCKING)
    const until = Date.now() + LOCK_TIMEOUT_MS
    while (true) {
      try {
        await locking.acquire(lock.keys, {
          ownerId: lock.ownerId,
          expire: LOCK_TTL_S,
        })
        return new StepResponse(lock, lock)
      } catch (error) {
        await locking.release(lock.keys, { ownerId: lock.ownerId })
        if (Date.now() >= until) {
          throw error
        }
        await sleep(LOCK_RETRY_MS)
      }
    }
  },
  async (lock, { container }) => {
    if (lock?.keys.length) {
      await container
        .resolve(Modules.LOCKING)
        .release(lock.keys, { ownerId: lock.ownerId })
    }
  }
)

export const releaseWholesaleLocksStep = createStep(
  "release-wholesale-locks",
  async (lock: WholesaleLock, { container }) => {
    if (lock.keys.length) {
      await container
        .resolve(Modules.LOCKING)
        .release(lock.keys, { ownerId: lock.ownerId })
    }
    return new StepResponse(void 0)
  }
)
