import { logger } from "@medusajs/framework/logger"
import { MedusaError } from "@medusajs/framework/utils"
import { describeExternalError } from "../log/safe-error"

export type CepResult = {
  postal_code: string
  street: string
  neighborhood: string
  city: string
  state: string
  ibge_code: string
}

type Lookup = CepResult | "not_found" | "unavailable"

type Deps = { fetch?: typeof fetch; now?: () => number }

const TIMEOUT_MS = 3000
const CACHE_TTL_MS = 24 * 60 * 60 * 1000
const CACHE_MAX_ENTRIES = 5000

const cache = new Map<
  string,
  { result: CepResult | "not_found"; expiresAt: number }
>()

const text = (value: unknown) => (typeof value === "string" ? value : "")

/** O tempo-limite vale também para a leitura do corpo. */
async function getJson(url: string, fetcher: typeof fetch) {
  const res = await fetcher(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
  const body = res.ok
    ? ((await res.json()) as Record<string, unknown>)
    : undefined
  return { status: res.status, body }
}

/** Lança se a resposta não serve, para o chamador tentar o outro serviço. */
function address(
  status: number,
  fields: Omit<CepResult, "postal_code">,
  postalCode: string
): CepResult {
  if (!fields.city || !fields.state) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `resposta inesperada (HTTP ${status})`
    )
  }
  return { postal_code: postalCode, ...fields }
}

async function viaCep(cep: string, fetcher: typeof fetch) {
  const { status, body } = await getJson(
    `https://viacep.com.br/ws/${cep}/json/`,
    fetcher
  )
  if (body?.erro === true || body?.erro === "true") {
    return "not_found" as const
  }
  return address(
    status,
    {
      street: text(body?.logradouro),
      neighborhood: text(body?.bairro),
      city: text(body?.localidade),
      state: text(body?.uf),
      ibge_code: text(body?.ibge),
    },
    cep
  )
}

async function brasilApi(cep: string, fetcher: typeof fetch) {
  const { status, body } = await getJson(
    `https://brasilapi.com.br/api/cep/v1/${cep}`,
    fetcher
  )
  if (status === 404) {
    return "not_found" as const
  }
  return address(
    status,
    {
      street: text(body?.street),
      neighborhood: text(body?.neighborhood),
      city: text(body?.city),
      state: text(body?.state),
      // Ausente quando o provedor de origem da BrasilAPI não informa.
      ibge_code: text((body?.ibge as { city?: unknown } | undefined)?.city),
    },
    cep
  )
}

type Answer = { result: Lookup; keep: boolean }

async function query(cep: string, fetcher: typeof fetch): Promise<Answer> {
  for (const [name, service] of [
    ["ViaCEP", viaCep],
    ["BrasilAPI", brasilApi],
  ] as const) {
    try {
      const result = await service(cep, fetcher)
      // A BrasilAPI só é consultada com o ViaCEP fora, e o 404 dela não basta
      // para dar o CEP como inexistente por 24 h.
      return {
        result,
        keep: !(service === brasilApi && result === "not_found"),
      }
    } catch (error) {
      // Sem o CEP no log.
      logger.warn(
        `Consulta de CEP: ${name} falhou: ${describeExternalError(error)}`
      )
    }
  }
  return { result: "unavailable", keep: false }
}

/**
 * Endereço de um CEP (8 dígitos) pelo ViaCEP e, se ele falhar, pela BrasilAPI.
 * O endereço e o `not_found` do ViaCEP ficam 24 h na memória do processo.
 */
export async function lookupCep(cep: string, deps: Deps = {}): Promise<Lookup> {
  const now = deps.now ?? Date.now
  const cached = cache.get(cep)
  if (cached && cached.expiresAt > now()) {
    return cached.result
  }
  const { result, keep } = await query(cep, deps.fetch ?? fetch)
  if (keep && result !== "unavailable") {
    // Reinsere no fim: a primeira chave do Map é sempre a mais antiga.
    cache.delete(cep)
    cache.set(cep, { result, expiresAt: now() + CACHE_TTL_MS })
    if (cache.size > CACHE_MAX_ENTRIES) {
      cache.delete(cache.keys().next().value!)
    }
  }
  return result
}
