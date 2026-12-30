import { createHmac } from "crypto"
import { createServer, type IncomingMessage, type Server } from "http"
import type { MpOrder } from "../../src/lib/mercadopago/types"

export type FakeCall = {
  method: string
  path: string
  body?: unknown
  idempotencyKey?: string
}

type Failure = { method: string; status: number; times: number; skip: number }

const PORT = 9877

const readBody = (req: IncomingMessage) =>
  new Promise<unknown>((resolve) => {
    let raw = ""
    req.on("data", (chunk) => (raw += chunk))
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : undefined)
      } catch {
        resolve(undefined)
      }
    })
  })

/**
 * A API de Orders do Mercado Pago em memória, em `MERCADOPAGO_API_URL`. Guarda
 * as Orders e registra cada chamada.
 */
export class FakeMercadoPago {
  readonly orders = new Map<string, MpOrder>()
  readonly calls: FakeCall[] = []
  private readonly byKey = new Map<string, string>()
  private failures: Failure[] = []
  private server?: Server
  private seq = 0

  async start(): Promise<void> {
    this.server = createServer(async (req, res) => {
      const body = await readBody(req)
      const path = (req.url ?? "").split("?")[0]
      const method = req.method ?? "GET"
      const key = req.headers["x-idempotency-key"]
      this.calls.push({
        method,
        path,
        body,
        idempotencyKey: typeof key === "string" ? key : undefined,
      })
      const send = (status: number, data: unknown) => {
        res.writeHead(status, { "Content-Type": "application/json" })
        res.end(JSON.stringify(data))
      }

      const failure = this.failures.find((f) => f.method === method && f.times > 0)
      if (failure && failure.skip > 0) {
        failure.skip--
      } else if (failure) {
        failure.times--
        return send(failure.status, { code: "fake_failure" })
      }

      const match = path.match(/^\/v1\/orders(?:\/([^/]+))?(?:\/(cancel|refund))?$/)
      if (!match) {
        return send(404, { code: "not_found" })
      }
      const [, rawId, action] = match
      if (!rawId && method === "POST") {
        return send(201, this.create(body as any, typeof key === "string" ? key : undefined))
      }
      const order = rawId && this.orders.get(decodeURIComponent(rawId))
      if (!order) {
        return send(404, { code: "order_not_found" })
      }
      if (method === "GET" && !action) {
        return send(200, order)
      }
      if (method === "POST" && action === "cancel") {
        Object.assign(order, { status: "canceled", status_detail: "canceled" })
        return send(200, order)
      }
      if (method === "POST" && action === "refund") {
        const partial = (body as any)?.transactions?.[0]
        const cents = (value: unknown) => Math.round(Number(value) * 100)
        const transactions = (order.transactions ??= {})
        const refunds = (transactions.refunds ??= [])
        const paid = (transactions.payments ?? []).reduce(
          (total, payment) => total + cents(payment.amount),
          0
        )
        const refunded = refunds.reduce((total, refund) => total + cents(refund.amount), 0)
        // Como o MP: cada estorno entra na lista; o total devolve o que resta.
        refunds.push({
          id: `REF-${order.id}-${refunds.length + 1}`,
          transaction_id: partial?.id ?? transactions.payments?.[0]?.id ?? "",
          amount: ((partial ? cents(partial.amount) : paid - refunded) / 100).toFixed(2),
          status: "processed",
        })
        Object.assign(
          order,
          partial
            ? { status: "processed", status_detail: "partially_refunded" }
            : { status: "refunded", status_detail: "refunded" }
        )
        return send(200, order)
      }
      return send(404, { code: "not_found" })
    })
    await new Promise<void>((resolve) =>
      this.server!.listen(PORT, "127.0.0.1", resolve)
    )
  }

  async stop(): Promise<void> {
    await new Promise<void>((resolve) =>
      this.server ? this.server.close(() => resolve()) : resolve()
    )
  }

  reset(): void {
    this.orders.clear()
    this.byKey.clear()
    this.calls.length = 0
    this.failures = []
  }

  /**
   * As próximas `times` chamadas com `method` devolvem `status`, depois de
   * deixar passar as `skip` primeiras.
   */
  fail(method: "GET" | "POST", status: number, times = Infinity, skip = 0): void {
    this.failures.push({ method, status, times, skip })
  }

  /** Uma Order criada fora da loja (para testes de adoção). */
  add(cartId: string, totalAmount: string): MpOrder {
    return this.create({ external_reference: cartId, total_amount: totalAmount })
  }

  /** Pagamento aprovado do valor dado (o total da Order, se omitido). */
  approve(id: string, amount?: string): MpOrder {
    const order = this.orders.get(id)!
    Object.assign(order, {
      status: "processed",
      status_detail: "accredited",
      transactions: {
        payments: [
          {
            id: `PAY-${id}`,
            amount: amount ?? order.total_amount,
            status: "processed",
            status_detail: "accredited",
          },
        ],
      },
    })
    return order
  }

  refunds(): FakeCall[] {
    return this.calls.filter((call) => call.path.endsWith("/refund"))
  }

  /** Chamadas que mudam dinheiro ou estado no MP: estorno e cancelamento. */
  moneyCalls(): FakeCall[] {
    return this.calls.filter(
      (call) => call.path.endsWith("/refund") || call.path.endsWith("/cancel")
    )
  }

  private create(
    body: { external_reference: string; total_amount: string },
    key?: string
  ): MpOrder {
    const existing = key && this.byKey.get(key)
    if (existing) {
      return this.orders.get(existing)!
    }
    const id = `ORDTEST${++this.seq}`
    const order: MpOrder = {
      id,
      status: "action_required",
      status_detail: "waiting_payment",
      external_reference: body.external_reference,
      total_amount: body.total_amount,
      checkout_url: `https://mp.test/checkout/${id}`,
    }
    this.orders.set(id, order)
    if (key) {
      this.byKey.set(key, id)
    }
    return order
  }
}

/** Cabeçalhos de uma notificação assinada como o painel do MP assina. */
export function signedWebhookHeaders(
  secret: string,
  dataId: string,
  requestId = `req-${Date.now()}`
): Record<string, string> {
  const ts = String(Date.now())
  const v1 = createHmac("sha256", secret)
    .update(`id:${dataId.toLowerCase()};request-id:${requestId};ts:${ts};`)
    .digest("hex")
  return { "x-signature": `ts=${ts},v1=${v1}`, "x-request-id": requestId }
}
