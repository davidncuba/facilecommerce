import { latestQuoteForCart } from "../../../lib/melhorenvio/quote-cache"
import type { FreightContext } from "../../../lib/melhorenvio/types"
import MelhorEnvioFulfillmentProviderService from "../service"

const services = [
  { id: 1, name: "PAC", carrier: "Correios" },
  { id: 2, name: "SEDEX", carrier: "Correios" },
  { id: 3, name: ".Package", carrier: "Jadlog" },
]

const provider = () =>
  new MelhorEnvioFulfillmentProviderService(
    { logger: { warn: jest.fn() } as never },
    { token: "token", environment: "sandbox", userAgent: "Loja", services }
  )

let fetchSpy: jest.SpyInstance
let nextKey = 0

const answer = () =>
  new Response(
    JSON.stringify([
      { id: 1, name: "PAC", price: "25.00", delivery_time: 8, company: { name: "Correios" } },
      { id: 2, name: "SEDEX", price: "40.00", delivery_time: 3, company: { name: "Correios" } },
      { id: 3, name: ".Package", error: "não atende", company: { name: "Jadlog" } },
    ])
  )

beforeEach(() => {
  fetchSpy = jest.spyOn(global, "fetch").mockImplementation(async () => answer())
})
afterEach(() => jest.restoreAllMocks())

const freight = (extra: Partial<FreightContext> = {}): FreightContext => ({
  request: {
    from_postal_code: "01001000",
    to_postal_code: "20040020",
    volumes: [{ weight_kg: 1, length_cm: 20, width_cm: 10, height_cm: 1, insurance_value: 10 }],
    services: [1, 2, 3],
  },
  missing_variant_ids: [],
  production_days: 2,
  free_shipping: false,
  cache_key: `key-${nextKey++}`,
  ...extra,
})

const price = (serviceId: number, melhorenvio?: FreightContext, cartId = "cart_1") =>
  provider().calculatePrice({ service_id: serviceId }, {}, {
    id: cartId,
    melhorenvio,
  } as never)

// Sem preço, e sem lançar: um erro derrubaria o cálculo de todas as opções.
const noPrice = {
  calculated_amount: undefined,
  is_calculated_price_tax_inclusive: false,
}

it("calcula o preço de todas as opções", async () => {
  await expect(provider().canCalculate({} as never)).resolves.toBe(true)
})

it("lista um serviço do perfil por opção", async () => {
  await expect(provider().getFulfillmentOptions()).resolves.toEqual([
    { id: "melhorenvio-1", service_id: 1, name: "PAC", carrier: "Correios" },
    { id: "melhorenvio-2", service_id: 2, name: "SEDEX", carrier: "Correios" },
    { id: "melhorenvio-3", service_id: 3, name: ".Package", carrier: "Jadlog" },
  ])
  await expect(provider().validateOption({ service_id: 2 })).resolves.toBe(true)
  await expect(provider().validateOption({ service_id: 9 })).resolves.toBe(false)
})

it("devolve o preço cotado com uma só chamada para todas as opções", async () => {
  const context = freight()
  const [pac, sedex] = await Promise.all([price(1, context), price(2, context)])
  expect(pac).toEqual({ calculated_amount: 25, is_calculated_price_tax_inclusive: true })
  expect(sedex).toEqual({ calculated_amount: 40, is_calculated_price_tax_inclusive: true })
  expect(fetchSpy).toHaveBeenCalledTimes(1)
  expect(latestQuoteForCart("cart_1")).toMatchObject({
    key: context.cache_key,
    production_days: 2,
    free_shipping: false,
    cheapest_service_id: 1,
  })
})

it("aplica a regra de frete grátis atual mesmo com a cotação guardada", async () => {
  const context = freight({ free_shipping: true, production_days: 4 })
  await expect(price(1, context)).resolves.toMatchObject({ calculated_amount: 0 })
  await expect(price(2, context)).resolves.toMatchObject({ calculated_amount: 40 })

  const off = { ...context, free_shipping: false, production_days: 1 }
  await expect(price(1, off, "cart_2")).resolves.toMatchObject({ calculated_amount: 25 })
  expect(latestQuoteForCart("cart_2")).toMatchObject({ free_shipping: false, production_days: 1 })
  expect(fetchSpy).toHaveBeenCalledTimes(1)
})

it.each([
  ["sem contexto de frete", () => undefined],
  ["item sem dados de envio", () => freight({ missing_variant_ids: ["variant_1"] })],
  ["sem pedido de cotação", () => freight({ request: null })],
])("não oferece a opção: %s", async (_name, context) => {
  await price(1, freight(), "cart_3")
  fetchSpy.mockClear()

  await expect(price(1, context(), "cart_3")).resolves.toStrictEqual(noPrice)
  expect(fetchSpy).not.toHaveBeenCalled()
  // a cotação anterior não vale mais para o carrinho
  expect(latestQuoteForCart("cart_3")).toBeUndefined()
})

it("não oferece a opção sem cotação e tenta de novo na vez seguinte", async () => {
  fetchSpy.mockImplementationOnce(async () => new Response("", { status: 503 }))
  const context = freight()
  await expect(price(1, context)).resolves.toStrictEqual(noPrice)
  expect(latestQuoteForCart("cart_1")?.result).toEqual({ ok: false, reason: "unavailable" })
  await expect(price(1, context)).resolves.toMatchObject({ calculated_amount: 25 })
})

it("não dá preço ao serviço fora da cotação sem atrapalhar os outros", async () => {
  const context = freight()
  await expect(
    Promise.all([price(1, context), price(3, context)])
  ).resolves.toStrictEqual([
    { calculated_amount: 25, is_calculated_price_tax_inclusive: true },
    noPrice,
  ])
  expect(latestQuoteForCart("cart_1")?.key).toBe(context.cache_key)
})

it("não dá preço sem serviços configurados", async () => {
  fetchSpy.mockImplementation(async () => new Response("[]"))
  const request = { ...freight().request!, services: [] }
  const sut = new MelhorEnvioFulfillmentProviderService(
    { logger: { warn: jest.fn() } as never },
    { token: "token", environment: "sandbox", userAgent: "Loja", services: [] }
  )
  await expect(
    sut.calculatePrice({}, {}, { id: "cart_1", melhorenvio: freight({ request }) } as never)
  ).resolves.toStrictEqual(noPrice)
})

it("repassa os dados do método de entrega e não chama o Melhor Envio no atendimento", async () => {
  await expect(provider().validateFulfillmentData({}, { a: 1 }, {} as never)).resolves.toEqual({ a: 1 })
  await expect(provider().createFulfillment({ a: 1 })).resolves.toEqual({ data: { a: 1 }, labels: [] })
  await expect(provider().cancelFulfillment()).resolves.toEqual({})
  await expect(provider().createReturnFulfillment()).resolves.toEqual({ data: {}, labels: [] })
  expect(fetchSpy).not.toHaveBeenCalled()
})
