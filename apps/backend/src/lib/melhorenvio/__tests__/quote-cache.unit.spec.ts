import {
  chargedPrice,
  cheapestServiceId,
  forgetQuoteForCart,
  getOrQuote,
  latestQuoteForCart,
  recordQuoteForCart,
} from "../quote-cache"
import type { FreightQuote, QuoteResult } from "../types"

const ok: QuoteResult = {
  ok: true,
  quotes: [
    { service_id: 2, name: "SEDEX", carrier: "Correios", price: 40, delivery_days: 3 },
    { service_id: 1, name: "PAC", carrier: "Correios", price: 25, delivery_days: 8 },
  ],
}

const quote = (key: string, extra: Partial<FreightQuote> = {}): FreightQuote => ({
  key,
  result: ok,
  production_days: 2,
  free_shipping: false,
  cheapest_service_id: 1,
  volumes: [],
  quoted_at: "2026-12-30T12:00:00.000Z",
  ...extra,
})

beforeEach(() => jest.useFakeTimers())
afterEach(() => jest.useRealTimers())

it("a mesma chave não cota de novo por 10 minutos", async () => {
  const run = jest.fn(async () => quote("a"))
  await getOrQuote("a", run)
  await jest.advanceTimersByTimeAsync(10 * 60_000 - 1)
  await expect(getOrQuote("a", run)).resolves.toEqual(quote("a"))
  expect(run).toHaveBeenCalledTimes(1)

  await jest.advanceTimersByTimeAsync(1)
  await getOrQuote("a", run)
  expect(run).toHaveBeenCalledTimes(2)
})

it("chamadas simultâneas com a mesma chave dividem uma cotação", async () => {
  const run = jest.fn(async () => quote("b"))
  const [first, second] = await Promise.all([getOrQuote("b", run), getOrQuote("b", run)])
  expect(run).toHaveBeenCalledTimes(1)
  expect(first).toBe(second)
})

it("cotação indisponível ou com falha não fica guardada", async () => {
  const run = jest.fn(async () =>
    quote("c", { result: { ok: false, reason: "unavailable" }, cheapest_service_id: null })
  )
  await getOrQuote("c", run)
  await getOrQuote("c", run)
  expect(run).toHaveBeenCalledTimes(2)

  await expect(getOrQuote("d", async () => Promise.reject(new Error("x")))).rejects.toThrow("x")
  await expect(getOrQuote("d", async () => quote("d"))).resolves.toEqual(quote("d"))
})

it("guarda a última cotação de cada carrinho por 10 minutos", async () => {
  recordQuoteForCart("cart_1", quote("a"))
  recordQuoteForCart("cart_1", quote("b"))
  expect(latestQuoteForCart("cart_1")?.key).toBe("b")
  expect(latestQuoteForCart("cart_2")).toBeUndefined()

  await jest.advanceTimersByTimeAsync(10 * 60_000)
  expect(latestQuoteForCart("cart_1")).toBeUndefined()

  recordQuoteForCart("cart_1", quote("a"))
  forgetQuoteForCart("cart_1")
  expect(latestQuoteForCart("cart_1")).toBeUndefined()
})

it("acha o serviço cotado mais barato", () => {
  expect(cheapestServiceId(ok)).toBe(1)
  expect(cheapestServiceId({ ok: true, quotes: [] })).toBeNull()
  expect(cheapestServiceId({ ok: false, reason: "unavailable" })).toBeNull()
})

it("frete grátis zera só a mais barata", () => {
  const free = quote("a", { free_shipping: true })
  expect(chargedPrice(free, 1)).toBe(0)
  expect(chargedPrice(free, 2)).toBe(40)
  expect(chargedPrice(quote("a"), 1)).toBe(25)
})

it("serviço não cotado não tem preço", () => {
  expect(chargedPrice(quote("a", { free_shipping: true }), 3)).toBeNull()
  expect(
    chargedPrice(quote("a", { result: { ok: false, reason: "unavailable" } }), 1)
  ).toBeNull()
})
