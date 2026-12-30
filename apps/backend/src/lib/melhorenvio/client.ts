import type { QuoteRequest, QuoteResult, ServiceQuote } from "./types"

const BASE_URLS = {
  sandbox: "https://sandbox.melhorenvio.com.br/api/v2",
  production: "https://melhorenvio.com.br/api/v2",
}
const TIMEOUT_MS = 8000
const UNAVAILABLE: QuoteResult = { ok: false, reason: "unavailable" }

/** Um item da resposta. Os valores podem vir como texto ("25.90"). */
type ApiService = {
  id?: number
  name?: string
  price?: string | number
  custom_price?: string | number
  delivery_time?: number
  custom_delivery_time?: number
  company?: { name?: string }
  error?: string
}

/** Serviço com erro, sem preço ou sem prazo fica de fora: nada é inventado. */
function toQuote(
  item: ApiService | null,
  services: number[]
): ServiceQuote | null {
  if (!item || item.error || !services.includes(Number(item.id))) {
    return null
  }
  const price = Number(item.custom_price ?? item.price)
  const days = Number(item.custom_delivery_time ?? item.delivery_time)
  if (!Number.isFinite(price) || price <= 0) {
    return null
  }
  if (!Number.isInteger(days) || days < 0) {
    return null
  }
  return {
    service_id: Number(item.id),
    name: item.name ?? "",
    carrier: item.company?.name ?? "",
    price,
    delivery_days: days,
  }
}

/** Só o cálculo de frete: a loja não compra etiqueta. */
export class MelhorEnvioClient {
  constructor(
    private readonly options: {
      token: string
      environment: "sandbox" | "production"
      userAgent: string
      fetch?: typeof fetch
      timeoutMs?: number
      /** Recebe só o status: nada de token nem de corpo no log. */
      logger?: { warn(message: string): void }
    }
  ) {}

  async calculate(request: QuoteRequest): Promise<QuoteResult> {
    const { token, environment, userAgent, logger } = this.options
    // O global é lido a cada chamada para os testes poderem simulá-lo.
    const fetcher = this.options.fetch ?? fetch

    // O tempo-limite vale também para a leitura do corpo.
    const controller = new AbortController()
    const timer = setTimeout(
      () => controller.abort(),
      this.options.timeoutMs ?? TIMEOUT_MS
    )
    let status = 0
    try {
      const res = await fetcher(
        `${BASE_URLS[environment]}/me/shipment/calculate`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "application/json",
            "Content-Type": "application/json",
            "User-Agent": userAgent,
          },
          body: JSON.stringify({
            from: { postal_code: request.from_postal_code },
            to: { postal_code: request.to_postal_code },
            // Em `volumes` o valor declarado se chama `insurance`
            // (`insurance_value` é do formato por produtos).
            volumes: request.volumes.map((v) => ({
              weight: v.weight_kg,
              length: v.length_cm,
              width: v.width_cm,
              height: v.height_cm,
              insurance: v.insurance_value,
            })),
            services: request.services.join(","),
          }),
          signal: controller.signal,
        }
      )
      status = res.status
      const body: unknown = res.ok ? await res.json() : undefined
      if (Array.isArray(body)) {
        const quotes = body
          .map((item) => toQuote(item, request.services))
          .filter((quote): quote is ServiceQuote => quote !== null)
        return { ok: true, quotes }
      }
    } catch {
      // Rede, tempo esgotado ou JSON inválido: cai no aviso abaixo.
    } finally {
      clearTimeout(timer)
    }

    logger?.warn(
      `Melhor Envio: cotação indisponível (${status ? `HTTP ${status}` : "sem resposta"})`
    )
    return UNAVAILABLE
  }
}
