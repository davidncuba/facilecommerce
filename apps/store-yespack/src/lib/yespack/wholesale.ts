import { sdk } from "@lib/config"

export type WholesaleTier = {
  min_quantity: number
  max_quantity: number | null
  discount_percent: number
}

/**
 * Faixas de atacado da loja. O backend devolve `[]` com a flag
 * `features.wholesale` desligada.
 */
export async function listWholesaleTiers(): Promise<WholesaleTier[]> {
  return sdk.client
    .fetch<{ tiers: WholesaleTier[] }>("/store/wholesale/tiers", {
      method: "GET",
      next: { revalidate: 300, tags: ["wholesale-tiers"] },
      cache: "force-cache",
    })
    .then(({ tiers }) => tiers ?? [])
}

/**
 * A loja só mostra atacado quando o backend tem ao menos uma faixa. Se a API
 * falhar, o atacado fica escondido: mostrar condições que o servidor não
 * confirma seria pior.
 */
export async function isWholesaleEnabled(): Promise<boolean> {
  try {
    return (await listWholesaleTiers()).length > 0
  } catch {
    return false
  }
}
