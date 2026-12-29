import {
  getActiveTier,
  type WholesaleTier,
} from "@facilecommerce/ui/lib/wholesale"
import { isSoldOut, sellableMax } from "@lib/yespack/quantity"
import type { VariantSpecView } from "@lib/yespack/specs"

/** Variante como a página do produto passa ao cliente (dados serializáveis). */
export type BuyVariant = {
  id: string
  title: string
  /** Preço base por caixa (quantidade 1, sem faixa). */
  price: number
  /** Disponível para venda; `null` é sem limite. */
  available: number | null
  /** Caixas desta variante que o cliente já tem no carrinho. */
  inCart?: number
  /** `null` quando as especificações não vieram: mínimo e passo 1. */
  spec: VariantSpecView | null
  /** Só as faixas de atacado, sem a faixa base. */
  tiers: WholesaleTier[]
}

export type BuyState = {
  min: number
  step: number
  /** Teto do seletor; `null` sem limite, `0` esgotado. */
  max: number | null
  soldOut: boolean
  /**
   * Sem mais para comprar só porque o estoque já está no carrinho do cliente
   * (para os outros a variante não está esgotada).
   */
  heldInCart: boolean
  /** Faixa de atacado da quantidade; `null` é o preço base. */
  activeTier: WholesaleTier | null
  unitEstimate: number
  totalEstimate: number
}

/** Centavos inteiros, para o total não sair com resto de ponto flutuante. */
const roundMoney = (value: number) => Math.round(value * 100) / 100

/**
 * Estado de compra da variante para uma quantidade. É só estimativa: o preço
 * que vale é o que o servidor cobra no carrinho.
 */
export function buyState(
  variant: Pick<BuyVariant, "price" | "available" | "inCart">,
  spec: Pick<VariantSpecView, "minQuantity" | "stepQuantity"> | null,
  tiers: WholesaleTier[],
  quantity: number
): BuyState {
  const min = spec?.minQuantity ?? 1
  const step = spec?.stepQuantity ?? 1
  const activeTier = getActiveTier(tiers, quantity)
  const unitEstimate = activeTier?.unitAmount ?? variant.price
  // o Medusa só confere a quantidade nova, não a linha somada: o que já está
  // no carrinho sai do disponível aqui
  const remaining =
    variant.available === null
      ? null
      : Math.max(0, variant.available - (variant.inCart ?? 0))
  const soldOut = isSoldOut(remaining, min, step)

  return {
    min,
    step,
    max: sellableMax(remaining, min, step),
    soldOut,
    heldInCart: soldOut && !isSoldOut(variant.available, min, step),
    activeTier,
    unitEstimate,
    totalEstimate: roundMoney(unitEstimate * quantity),
  }
}

/**
 * Faixas para a barra e a tabela, com a faixa base (de 1 até antes da
 * primeira de atacado) na frente. Sem atacado, nenhuma faixa: os componentes
 * não mostram nada.
 */
export function withBaseTier(
  tiers: WholesaleTier[],
  basePrice: number
): WholesaleTier[] {
  const first = tiers[0]

  if (!first) {
    return []
  }

  if (first.minQuantity <= 1) {
    return tiers
  }

  return [
    {
      minQuantity: 1,
      maxQuantity: first.minQuantity - 1,
      unitAmount: basePrice,
    },
    ...tiers,
  ]
}
