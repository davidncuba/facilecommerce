import { createMercadoPagoClient, MercadoPagoError } from "../client"
import type { MpCreateOrderBody } from "../types"

const token = "APP_USR-token-secreto"
const order = { id: "ORD1", status: "created" }
const createBody = { external_reference: "cart_01ABC" } as MpCreateOrderBody

const fakeFetch = (status = 200, body: unknown = order) =>
  jest.fn(
    async (_url: any, _init?: RequestInit) =>
      new Response(JSON.stringify(body), { status })
  )

const client = (fetch: typeof globalThis.fetch, baseUrl = "https://mp.test") =>
  createMercadoPagoClient({ accessToken: token, baseUrl, fetch })

const call = (fetch: ReturnType<typeof fakeFetch>) => {
  const [url, init] = fetch.mock.calls[0]
  return {
    url,
    method: init!.method,
    headers: new Headers(init!.headers),
    body: init!.body,
  }
}

const failure = async (promise: Promise<unknown>) => {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e
  )
  expect(error).toBeInstanceOf(MercadoPagoError)
  return error as MercadoPagoError
}

describe("createMercadoPagoClient", () => {
  it("createOrder faz POST com o token e a chave de idempotência", async () => {
    const fetch = fakeFetch(201)

    expect(await client(fetch).createOrder(createBody, "key-1")).toEqual(order)

    const sent = call(fetch)
    expect(sent.url).toBe("https://mp.test/v1/orders")
    expect(sent.method).toBe("POST")
    expect(sent.headers.get("authorization")).toBe(`Bearer ${token}`)
    expect(sent.headers.get("x-idempotency-key")).toBe("key-1")
    expect(sent.headers.get("content-type")).toBe("application/json")
    expect(JSON.parse(sent.body as string)).toEqual(createBody)
  })

  it("usa a API do Mercado Pago por padrão", async () => {
    const fetch = fakeFetch()

    await createMercadoPagoClient({ accessToken: token, fetch }).getOrder("O1")

    expect(call(fetch).url).toBe("https://api.mercadopago.com/v1/orders/O1")
  })

  it("getOrder faz GET sem chave de idempotência", async () => {
    const fetch = fakeFetch()

    expect(await client(fetch).getOrder("ORD1")).toEqual(order)

    const sent = call(fetch)
    expect(sent.url).toBe("https://mp.test/v1/orders/ORD1")
    expect(sent.method).toBe("GET")
    expect(sent.headers.get("authorization")).toBe(`Bearer ${token}`)
    expect(sent.headers.has("x-idempotency-key")).toBe(false)
  })

  it("cancelOrder faz POST em /cancel sem corpo", async () => {
    const fetch = fakeFetch()

    await client(fetch).cancelOrder("ORD1", "key-2")

    const sent = call(fetch)
    expect(sent.url).toBe("https://mp.test/v1/orders/ORD1/cancel")
    expect(sent.method).toBe("POST")
    expect(sent.headers.get("x-idempotency-key")).toBe("key-2")
    expect(sent.body).toBeUndefined()
  })

  it("refundOrder sem partial manda corpo vazio", async () => {
    const fetch = fakeFetch()

    await client(fetch).refundOrder("ORD1", "key-3")

    const sent = call(fetch)
    expect(sent.url).toBe("https://mp.test/v1/orders/ORD1/refund")
    expect(sent.method).toBe("POST")
    expect(sent.headers.get("x-idempotency-key")).toBe("key-3")
    expect(sent.body).toBeUndefined()
  })

  it("refundOrder com partial manda a transação e o valor", async () => {
    const fetch = fakeFetch()

    await client(fetch).refundOrder("ORD1", "key-4", {
      transactionId: "PAY1",
      amount: "24.50",
    })

    expect(call(fetch).body).toBe(
      '{"transactions":[{"id":"PAY1","amount":"24.50"}]}'
    )
  })

  it("500 é transitório", async () => {
    const error = await failure(client(fakeFetch(500, {})).getOrder("ORD1"))

    expect(error).toMatchObject({ status: 500, transient: true })
  })

  it.each([
    ["no topo", { code: "cannot_cancel_order" }],
    ["em errors", { errors: [{ code: "cannot_cancel_order" }] }],
  ])("409 não é transitório e traz o code %s", async (_name, body) => {
    const error = await failure(
      client(fakeFetch(409, body)).cancelOrder("ORD1", "key")
    )

    expect(error).toMatchObject({
      status: 409,
      code: "cannot_cancel_order",
      transient: false,
    })
    expect(error.message).toContain("409")
    expect(error.message).toContain("cannot_cancel_order")
  })

  it("erro sem corpo JSON mantém o status", async () => {
    const fetch = jest.fn(async () => new Response("<html>", { status: 401 }))

    const error = await failure(client(fetch).getOrder("ORD1"))

    expect(error).toMatchObject({ status: 401, transient: false })
    expect(error.code).toBeUndefined()
  })

  it("resposta 2xx ilegível é transitória", async () => {
    const fetch = jest.fn(async () => new Response("<html>", { status: 200 }))

    const error = await failure(client(fetch).getOrder("ORD1"))

    expect(error).toMatchObject({ status: 200, transient: true })
  })

  it("erro de rede é transitório", async () => {
    const fetch = jest.fn(async () => {
      throw new TypeError("fetch failed")
    })

    const error = await failure(client(fetch).getOrder("ORD1"))

    expect(error).toMatchObject({ status: 0, transient: true })
  })

  it("timeout é transitório", async () => {
    const fetch = jest.fn(
      (_url: any, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init!.signal!.addEventListener("abort", () =>
            reject(init!.signal!.reason)
          )
        })
    )
    const mp = createMercadoPagoClient({
      accessToken: token,
      timeoutMs: 10,
      fetch,
    })

    const error = await failure(mp.getOrder("ORD1"))

    expect(error).toMatchObject({ status: 0, transient: true })
  })

  it.each<[string, () => Promise<Response>]>([
    [
      "erro de rede",
      async () => {
        throw new TypeError(`Bearer ${token} is an invalid header value`)
      },
    ],
    [
      "resposta de erro",
      async () =>
        new Response(
          JSON.stringify({ message: token, payer: { email: "a@b.com" } }),
          { status: 400 }
        ),
    ],
  ])("a mensagem nunca contém o token nem o corpo: %s", async (_n, fetch) => {
    const error = await failure(client(jest.fn(fetch)).getOrder("ORD1"))

    for (const text of [error.message, error.stack, JSON.stringify(error)]) {
      expect(text).not.toContain(token)
      expect(text).not.toContain("a@b.com")
    }
  })
})
