import type { WholesaleTier } from "@facilecommerce/ui/lib/wholesale"
import { sdk } from "@lib/config"
import { CATALOG_REVALIDATE_SECONDS } from "@lib/yespack/cache"
import { getAuthHeaders, getCacheOptions } from "@lib/data/cookies"

export type StoreTier = {
  minQuantity: number
  maxQuantity: number | null
  discountPercent: number
}

type ApiRange = { min_quantity: number; max_quantity: number | null }

/** Limite de ids por chamada em `GET /store/wholesale/variants`. */
const IDS_PER_REQUEST = 100

const fetchWholesale = async <T>(
  path: string,
  tag: string,
  query?: Record<string, string>
): Promise<T> =>
  sdk.client.fetch<T>(path, {
    method: "GET",
    query,
    headers: { ...(await getAuthHeaders()) },
    // O revalidate faz uma mudança feita no admin aparecer sem novo deploy.
    next: {
      revalidate: CATALOG_REVALIDATE_SECONDS,
      tags: [tag, ...((await getCacheOptions(tag)).tags ?? [])],
    },
    cache: "force-cache",
  })

const byMinimum = (a: { minQuantity: number }, b: { minQuantity: number }) =>
  a.minQuantity - b.minQuantity

/**
 * Faixas de atacado da loja, ordenadas pelo mínimo. O backend devolve `[]`
 * com a flag `features.wholesale` desligada.
 */
export async function getStoreTiers(): Promise<StoreTier[]> {
  const { tiers } = await fetchWholesale<{
    tiers: (ApiRange & { discount_percent: number })[]
  }>("/store/wholesale/tiers", "wholesale-tiers")

  return tiers
    .map((tier) => ({
      minQuantity: tier.min_quantity,
      maxQuantity: tier.max_quantity,
      discountPercent: tier.discount_percent,
    }))
    .sort(byMinimum)
}

/**
 * Preços de faixa por variante. Variante sem faixa (atacado desligado, fora do
 * canal ou sem preço de faixa) não entra no Map.
 */
export async function getVariantTiers(
  variantIds: string[]
): Promise<Map<string, WholesaleTier[]>> {
  const ids = [...new Set(variantIds)]
  const batches: string[][] = []

  for (let start = 0; start < ids.length; start += IDS_PER_REQUEST) {
    batches.push(ids.slice(start, start + IDS_PER_REQUEST))
  }

  const responses = await Promise.all(
    batches.map((batch) =>
      fetchWholesale<{
        variants: {
          variant_id: string
          tiers: (ApiRange & { amount: number })[]
        }[]
      }>("/store/wholesale/variants", "wholesale-variants", {
        // A rota aceita `ids=a,b`; a lista repetida viraria objeto no parser
        // de query do backend acima de 20 itens.
        ids: batch.join(","),
      })
    )
  )

  return new Map(
    responses
      .flatMap(({ variants }) => variants)
      .filter(({ tiers }) => tiers.length > 0)
      .map(({ variant_id, tiers }) => [
        variant_id,
        tiers
          .map((tier) => ({
            minQuantity: tier.min_quantity,
            maxQuantity: tier.max_quantity,
            unitAmount: tier.amount,
          }))
          .sort(byMinimum),
      ])
  )
}

/**
 * A loja só mostra atacado quando o backend tem ao menos uma faixa. Se a API
 * falhar, o atacado fica escondido: mostrar condições que o servidor não
 * confirma seria pior.
 */
export async function isWholesaleEnabled(): Promise<boolean> {
  try {
    return (await getStoreTiers()).length > 0
  } catch {
    return false
  }
}
