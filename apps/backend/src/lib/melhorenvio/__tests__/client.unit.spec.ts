import { MelhorEnvioClient } from "../client"
import type { QuoteRequest } from "../types"

const request: QuoteRequest = {
  from_postal_code: "01001000",
  to_postal_code: "20040020",
  volumes: [
    { weight_kg: 18, length_cm: 40, width_cm: 30, height_cm: 12, insurance_value: 150.5 },
  ],
  services: [1, 2, 3],
}

const service = (extra: Record<string, unknown> = {}) => ({
  id: 1,
  name: "PAC",
  price: "30.00",
  custom_price: "25.90",
  delivery_time: 9,
  custom_delivery_time: 7,
  company: { name: "Correios" },
  ...extra,
})

const respond = (body: unknown, status = 200) =>
  jest.fn(
    async (_url: string, _init: RequestInit) =>
      new Response(typeof body === "string" ? body : JSON.stringify(body), {
        status,
      })
  )

const client = (fetcher?: jest.Mock, environment: "sandbox" | "production" = "sandbox") =>
  new MelhorEnvioClient({
    token: "token-de-teste",
    environment,
    userAgent: "Loja (contato@loja.example)",
    fetch: fetcher as unknown as typeof fetch,
  })

afterEach(() => {
  jest.useRealTimers()
  jest.restoreAllMocks()
})

it("envia o cálculo com os cabeçalhos e o corpo da documentação", async () => {
  const fetcher = respond([service()])
  await client(fetcher).calculate(request)

  const [url, init] = fetcher.mock.calls[0]
  expect(url).toBe("https://sandbox.melhorenvio.com.br/api/v2/me/shipment/calculate")
  expect(init.method).toBe("POST")
  expect(init.headers).toEqual({
    Authorization: "Bearer token-de-teste",
    Accept: "application/json",
    "Content-Type": "application/json",
    "User-Agent": "Loja (contato@loja.example)",
  })
  expect(JSON.parse(init.body as string)).toEqual({
    from: { postal_code: "01001000" },
    to: { postal_code: "20040020" },
    volumes: [{ weight: 18, length: 40, width: 30, height: 12, insurance: 150.5 }],
    services: "1,2,3",
  })
})

it("usa a base de produção", async () => {
  const fetcher = respond([])
  await client(fetcher, "production").calculate(request)
  expect(fetcher.mock.calls[0][0]).toBe(
    "https://melhorenvio.com.br/api/v2/me/shipment/calculate"
  )
})

it("usa o fetch global do momento da chamada", async () => {
  const sut = client()
  const spy = jest.spyOn(global, "fetch").mockImplementation(async () => new Response("[]"))
  await expect(sut.calculate(request)).resolves.toEqual({ ok: true, quotes: [] })
  expect(spy).toHaveBeenCalledTimes(1)
})

it("lê o preço e o prazo personalizados e deixa fora o serviço com erro", async () => {
  const fetcher = respond([
    service(),
    service({ id: 2, name: "SEDEX", custom_price: undefined, custom_delivery_time: undefined, price: "41.35", delivery_time: 3 }),
    service({ id: 3, name: ".Package", company: { name: "Jadlog" }, error: "Serviço indisponível para o trecho." }),
  ])
  await expect(client(fetcher).calculate(request)).resolves.toEqual({
    ok: true,
    quotes: [
      { service_id: 1, name: "PAC", carrier: "Correios", price: 25.9, delivery_days: 7 },
      { service_id: 2, name: "SEDEX", carrier: "Correios", price: 41.35, delivery_days: 3 },
    ],
  })
})

it("descarta serviço sem preço ou sem prazo válido e serviço não pedido", async () => {
  const fetcher = respond([
    service({ custom_price: "", price: "" }),
    service({ id: 2, custom_delivery_time: undefined, delivery_time: undefined }),
    service({ id: 99 }),
  ])
  await expect(client(fetcher).calculate(request)).resolves.toEqual({ ok: true, quotes: [] })
})

it("resposta só com erros é uma cotação sem serviços", async () => {
  const fetcher = respond([{ id: 1, name: "PAC", error: "Peso acima do limite." }])
  await expect(client(fetcher).calculate(request)).resolves.toEqual({ ok: true, quotes: [] })
})

it.each([
  ["5xx", respond({ message: "erro" }, 502)],
  ["token recusado", respond({ message: "Unauthenticated." }, 401)],
  ["JSON inválido", respond("<html>")],
  ["corpo que não é uma lista", respond({ message: "?" })],
  ["falha de rede", jest.fn(async () => Promise.reject(new TypeError("fetch failed")))],
])("indisponível: %s", async (_name, fetcher) => {
  await expect(client(fetcher as jest.Mock).calculate(request)).resolves.toEqual({
    ok: false,
    reason: "unavailable",
  })
})

it("desiste depois de 8 segundos", async () => {
  jest.useFakeTimers()
  const fetcher = jest.fn(
    (_url: string, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) =>
        init.signal!.addEventListener("abort", () => reject(new Error("abort")))
      )
  )
  let result: unknown
  const pending = client(fetcher).calculate(request).then((r) => (result = r))

  await jest.advanceTimersByTimeAsync(7999)
  expect(result).toBeUndefined()
  await jest.advanceTimersByTimeAsync(1)
  await pending
  expect(result).toEqual({ ok: false, reason: "unavailable" })
})
