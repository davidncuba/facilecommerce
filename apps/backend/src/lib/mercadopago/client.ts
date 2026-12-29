import type { MpCreateOrderBody, MpOrder } from "./types"

const BASE_URL = "https://api.mercadopago.com"
const TIMEOUT_MS = 10000

/**
 * A mensagem leva só o status e o código: nada de token, de corpo da resposta
 * (que pode ter dados do comprador) nem da causa original, porque este erro
 * vai para o log.
 */
export class MercadoPagoError extends Error {
  readonly status: number
  readonly code?: string
  /** Vale tentar de novo: o resultado da chamada é desconhecido. */
  readonly transient: boolean

  constructor(input: { status: number; code?: string; transient: boolean }) {
    const status = input.status ? `HTTP ${input.status}` : "sem resposta"
    super(`Mercado Pago: ${status}${input.code ? ` (${input.code})` : ""}`)
    this.name = "MercadoPagoError"
    this.status = input.status
    this.code = input.code
    this.transient = input.transient
  }
}

export type MercadoPagoClient = {
  createOrder(
    body: MpCreateOrderBody,
    idempotencyKey: string
  ): Promise<MpOrder>
  getOrder(id: string): Promise<MpOrder>
  cancelOrder(id: string, idempotencyKey: string): Promise<MpOrder>
  /** Sem `partial`, estorna o valor todo. */
  refundOrder(
    id: string,
    idempotencyKey: string,
    partial?: { transactionId: string; amount: string }
  ): Promise<MpOrder>
}

type ErrorBody = { code?: unknown; errors?: { code?: unknown }[] }

function errorCode(body: unknown): string | undefined {
  const { code, errors } = (body ?? {}) as ErrorBody
  const found = code ?? errors?.[0]?.code
  return typeof found === "string" ? found : undefined
}

export function createMercadoPagoClient(opts: {
  accessToken: string
  baseUrl?: string
  timeoutMs?: number
  fetch?: typeof fetch
}): MercadoPagoClient {
  const {
    accessToken,
    baseUrl = BASE_URL,
    timeoutMs = TIMEOUT_MS,
    fetch: fetcher = fetch,
  } = opts

  async function request(
    method: "GET" | "POST",
    path: string,
    idempotencyKey?: string,
    body?: unknown
  ): Promise<MpOrder> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${accessToken}`,
    }
    if (idempotencyKey) {
      headers["X-Idempotency-Key"] = idempotencyKey
    }
    if (body) {
      headers["Content-Type"] = "application/json"
    }

    // O tempo-limite vale também para a leitura do corpo.
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    let status = 0
    let ok = false
    let data: unknown
    try {
      const res = await fetcher(`${baseUrl}${path}`, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      })
      status = res.status
      ok = res.ok
      data = await res.json()
    } catch {
      // Uma recusa sem corpo legível continua sendo uma recusa.
      if (!status || ok) {
        throw new MercadoPagoError({ status, transient: true })
      }
    } finally {
      clearTimeout(timer)
    }

    if (!ok) {
      throw new MercadoPagoError({
        status,
        code: errorCode(data),
        transient: status >= 500,
      })
    }
    return data as MpOrder
  }

  const orderPath = (id: string) => `/v1/orders/${encodeURIComponent(id)}`

  return {
    createOrder: (body, idempotencyKey) =>
      request("POST", "/v1/orders", idempotencyKey, body),
    getOrder: (id) => request("GET", orderPath(id)),
    cancelOrder: (id, idempotencyKey) =>
      request("POST", `${orderPath(id)}/cancel`, idempotencyKey),
    refundOrder: (id, idempotencyKey, partial) =>
      request(
        "POST",
        `${orderPath(id)}/refund`,
        idempotencyKey,
        partial && {
          transactions: [
            { id: partial.transactionId, amount: partial.amount },
          ],
        }
      ),
  }
}
