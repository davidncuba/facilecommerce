import type { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { StepResponse } from "@medusajs/framework/workflows-sdk"
import { updateCartPromotionsWorkflow } from "@medusajs/medusa/core-flows"
import type { TierPrice } from "../../lib/wholesale/compute"
import { loadVariantPrices } from "../../lib/wholesale/load"
import { loadCurrentStoreProfile } from "../../lib/store-profile"

/** Marca da linha em preço de atacado, lida pela loja para mostrar o selo. */
const WHOLESALE_TIER_KEY = "wholesale_tier_min_quantity"

type Line = {
  id: string
  variant_id?: string | null
  quantity: unknown
  unit_price: unknown
  is_custom_price?: boolean | null
  metadata?: Record<string, unknown> | null
}

/** Valor da marca numa linha; `""` apaga a chave (o módulo mescla a metadata). */
type MarkerChange = { id: string; value: number | "" }

/**
 * Faixa cujo preço é o unitário cobrado na linha. O Medusa cobra o menor entre
 * a price list de promoção e o preço da quantidade: se o unitário for o da
 * faixa (empate incluído), a linha está em atacado.
 */
const tierOf = (line: Line, tiers: TierPrice[]) => {
  const quantity = Number(line.quantity)
  const tier = tiers.find(
    (t) =>
      quantity >= t.min_quantity &&
      (t.max_quantity === null || quantity <= t.max_quantity)
  )
  return tier && tier.amount === Number(line.unit_price) ? tier : undefined
}

/** Mínimo da faixa de cada linha que está em preço de atacado. */
async function findWholesaleLines(
  container: MedusaContainer,
  cart: { currency_code?: string; items?: Line[] | null }
) {
  const result = new Map<string, number>()
  const profile = loadCurrentStoreProfile()
  // Desligado, nenhuma linha está em atacado, mesmo que um preço de faixa
  // ainda não tenha sido apagado pelo recálculo da subida.
  if (!profile.features.wholesale) {
    return result
  }
  const lines = (cart.items ?? []).filter(
    (line) => line.variant_id && !line.is_custom_price
  )
  // As faixas são gravadas só na moeda da loja.
  if (!lines.length || cart.currency_code !== profile.currency) {
    return result
  }
  const prices = await loadVariantPrices(container, [
    ...new Set(lines.map((line) => line.variant_id!)),
  ])
  for (const line of lines) {
    const tier = tierOf(line, prices.get(line.variant_id!)?.tiers ?? [])
    if (tier) {
      result.set(line.id, tier.min_quantity)
    }
  }
  return result
}

const currentMarker = (line: Line): number | "" => {
  const value = line.metadata?.[WHOLESALE_TIER_KEY]
  return typeof value === "number" ? value : ""
}

const saveMarkers = (container: MedusaContainer, changes: MarkerChange[]) =>
  container.resolve(Modules.CART).updateLineItems(
    changes.map(({ id, value }) => ({
      id,
      metadata: { [WHOLESALE_TIER_KEY]: value },
    }))
  )

// Este arquivo é o handler de `updateCartPromotionsWorkflow.hooks.setPromotionContext`.
// Cada hook de workflow aceita um único handler: para mudar o contexto das
// promoções, estenda este handler em vez de registrar outro.

/**
 * Todo fluxo que muda preço ou quantidade de linha termina no workflow de
 * promoções do carrinho, que chama este hook com as linhas já recalculadas.
 * Ele grava a marca de atacado nas linhas e as entrega às promoções como não
 * descontáveis: o cupom não soma com o atacado. As linhas continuam no
 * contexto para que os ajustes antigos delas sejam removidos.
 */
updateCartPromotionsWorkflow.hooks.setPromotionContext(
  async ({ cart }, { container }) => {
    const items: Line[] = (cart.items ?? []) as Line[]
    const wholesale = await findWholesaleLines(container, {
      currency_code: cart.currency_code,
      items,
    })

    const previous: MarkerChange[] = []
    const next: MarkerChange[] = []
    for (const line of items) {
      const value = wholesale.get(line.id) ?? ""
      if (currentMarker(line) !== value) {
        previous.push({ id: line.id, value: currentMarker(line) })
        next.push({ id: line.id, value })
      }
    }
    if (next.length) {
      await saveMarkers(container, next)
    }

    const context = wholesale.size
      ? {
          items: items.map((line) =>
            wholesale.has(line.id) ? { ...line, is_discountable: false } : line
          ),
        }
      : {}
    return new StepResponse(context, previous)
  },
  async (previous, { container }) => {
    if (previous?.length) {
      await saveMarkers(container, previous)
    }
  }
)
