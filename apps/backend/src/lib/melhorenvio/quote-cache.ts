import type { FreightQuote, FreightRecord, QuoteResult } from "./types"

/**
 * Cache em memória, por processo. Vale para as opções de um mesmo cálculo e
 * para os recálculos próximos; a chave muda com itens, quantidades ou CEP.
 */
const TTL_MS = 10 * 60_000

type Entry<T> = { value: T; expiresAt: number }

const quotes = new Map<string, Entry<Promise<FreightQuote>>>()
const carts = new Map<string, Entry<FreightQuote>>()
/** A chave do cálculo mais recente de cada carrinho. */
const wanted = new Map<string, Entry<string>>()

/**
 * Grava descartando as vencidas. Todas duram o mesmo e a regravada volta ao fim
 * do Map, então as vencidas estão sempre no começo.
 */
function put<T>(map: Map<string, Entry<T>>, key: string, value: T): Entry<T> {
  const now = Date.now()
  for (const [old, entry] of map) {
    if (entry.expiresAt > now) {
      break
    }
    map.delete(old)
  }
  const entry = { value, expiresAt: now + TTL_MS }
  map.delete(key)
  map.set(key, entry)
  return entry
}

function get<T>(map: Map<string, Entry<T>>, key: string): T | undefined {
  const entry = map.get(key)
  return entry && entry.expiresAt > Date.now() ? entry.value : undefined
}

/**
 * Chamadas simultâneas com a mesma chave dividem a promessa. Cotação
 * indisponível não fica guardada, para o "Tentar de novo" cotar de novo.
 */
export function getOrQuote(
  key: string,
  run: () => Promise<FreightQuote>
): Promise<FreightQuote> {
  const cached = get(quotes, key)
  if (cached) {
    return cached
  }
  const promise = run()
  const entry = put(quotes, key, promise)
  const discard = () => {
    if (quotes.get(key) === entry) {
      quotes.delete(key)
    }
  }
  promise.then((quote) => {
    if (!quote.result.ok) {
      discard()
    }
  }, discard)
  return promise
}

/** Marca o que o carrinho pede agora, antes de cotar. */
export function expectQuoteForCart(cartId: string, key: string): void {
  put(wanted, cartId, key)
}

/** Uma cotação antiga que demorou não passa por cima da que o carrinho pede. */
export function recordQuoteForCart(cartId: string, quote: FreightQuote): void {
  const expected = get(wanted, cartId)
  if (expected !== undefined && expected !== quote.key) {
    return
  }
  put(carts, cartId, quote)
}

export function forgetQuoteForCart(cartId: string): void {
  // Nenhuma chave é vazia: o que ainda estiver em cotação é descartado.
  put(wanted, cartId, "")
  carts.delete(cartId)
}

export function latestQuoteForCart(cartId: string): FreightQuote | undefined {
  return get(carts, cartId)
}

/** O serviço cotado com sucesso de menor preço; no empate, o primeiro. */
export function cheapestServiceId(result: QuoteResult): number | null {
  if (!result.ok || !result.quotes.length) {
    return null
  }
  return result.quotes.reduce((best, quote) =>
    quote.price < best.price ? quote : best
  ).service_id
}

/** O preço cobrado do cliente, ou `null` se o serviço não foi cotado. */
export function chargedPrice(
  quote: FreightQuote,
  serviceId: number
): number | null {
  if (!quote.result.ok) {
    return null
  }
  const service = quote.result.quotes.find((q) => q.service_id === serviceId)
  if (!service) {
    return null
  }
  return quote.free_shipping && serviceId === quote.cheapest_service_id
    ? 0
    : service.price
}

/** O registro do frete de um serviço, ou `null` se ele não foi cotado. */
export function freightRecord(
  quote: FreightQuote,
  serviceId: number
): FreightRecord | null {
  const charged = chargedPrice(quote, serviceId)
  if (charged === null || !quote.result.ok) {
    return null
  }
  const service = quote.result.quotes.find((q) => q.service_id === serviceId)!
  return {
    service_id: serviceId,
    name: service.name,
    carrier: service.carrier,
    real_price: service.price,
    charged_price: charged,
    free_shipping: charged === 0,
    carrier_days: service.delivery_days,
    production_days: quote.production_days,
    total_days: quote.production_days + service.delivery_days,
    volumes: quote.volumes,
    quoted_at: quote.quoted_at,
  }
}
