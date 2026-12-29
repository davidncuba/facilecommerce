"use client"

import { Button } from "@facilecommerce/ui/components/button"
import { Price } from "@facilecommerce/ui/components/price"
import { QuantitySelector } from "@facilecommerce/ui/components/quantity-selector"
import { toast } from "@facilecommerce/ui/components/sonner"
import { WholesaleProgress } from "@facilecommerce/ui/components/wholesale-progress"
import { WholesaleTierTable } from "@facilecommerce/ui/components/wholesale-tier-table"
import { formatMoney } from "@facilecommerce/ui/lib/money"
import { cn } from "@facilecommerce/ui/lib/utils"
import { notifyCartUpdated } from "@lib/util/cart-events"
import { cartErrorMessage } from "@lib/yespack/cart-messages"
import { measureLabel } from "@lib/yespack/measure"
import { clampQuantity, type ClampedQuantity } from "@lib/yespack/quantity"
import { STORE_CURRENCY, STORE_LOCALE } from "@lib/yespack/region-constants"
import { useRef, useState, useTransition } from "react"

import { addToCartAction } from "./actions"
import { type BuyVariant, buyState, withBaseTier } from "./buy-state"
import SpecsTable from "./specs-table"
import VariantPicker from "./variant-picker"

const money = (amount: number) =>
  formatMoney(amount, STORE_CURRENCY, STORE_LOCALE)

/** Aviso de quantidade ajustada, com o mesmo texto das recusas do servidor. */
function clampNotice(
  { reason, value }: ClampedQuantity,
  rules: { min: number; step: number }
): string | null {
  switch (reason) {
    case "min":
      return `A quantidade mínima deste produto é ${rules.min} caixas.`
    case "step":
      return `Este produto é vendido em múltiplos de ${rules.step} caixas.`
    case "max":
      return `Disponível: ${value} caixas.`
    default:
      return null
  }
}

const stateOf = (variant: BuyVariant, quantity: number) =>
  buyState(variant, variant.spec, variant.tiers, quantity)

const startingVariant = (variants: BuyVariant[]) =>
  variants.find((variant) => !stateOf(variant, 1).soldOut) ?? variants[0]

/**
 * Compra da página do produto: variante, quantidade (mínimo, múltiplo e
 * estoque), adicionar ao carrinho, atacado e especificações.
 */
export default function BuyBox({
  title,
  variants,
}: {
  title: string
  variants: BuyVariant[]
}) {
  // caixas de cada variante já no carrinho; muda depois de cada adição
  const [inCart, setInCart] = useState<Record<string, number>>(() =>
    Object.fromEntries(variants.map(({ id, inCart = 0 }) => [id, inCart]))
  )
  const current = variants.map((option) => ({
    ...option,
    inCart: inCart[option.id] ?? option.inCart ?? 0,
  }))
  const [variantId, setVariantId] = useState(() => startingVariant(current).id)
  const variant =
    current.find((candidate) => candidate.id === variantId) ?? current[0]
  const rules = stateOf(variant, 1)

  const [quantity, setQuantity] = useState(rules.min)
  const [notice, setNotice] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  // o texto que o cliente digitou: o seletor só entrega o valor já ajustado
  const typed = useRef<string | null>(null)

  const state = stateOf(variant, quantity)
  const measure = variant.spec && measureLabel(variant.spec)
  const tiers = withBaseTier(variant.tiers, variant.price)

  const apply = (raw: unknown) => {
    typed.current = null
    const result = clampQuantity(raw, rules)
    setQuantity(result.value)
    setNotice(clampNotice(result, rules))
  }

  const confirmTyped = () => {
    if (typed.current !== null) apply(typed.current)
  }

  const selectVariant = (id: string) => {
    const next = current.find((candidate) => candidate.id === id)

    if (!next || next.id === variant.id) {
      return
    }

    setVariantId(next.id)
    setQuantity(stateOf(next, 1).min)
    setNotice(null)
    typed.current = null
  }

  const add = () => {
    if (state.soldOut || pending) {
      return
    }

    startTransition(async () => {
      const result = await addToCartAction({
        variantId: variant.id,
        quantity,
      }).catch((error: unknown) => ({
        ok: false as const,
        message: cartErrorMessage(error),
      }))

      if (result.ok) {
        const nowInCart = result.inCart ?? variant.inCart + quantity
        const after = stateOf({ ...variant, inCart: nowInCart }, 1)
        // o que sobra pode ficar abaixo da quantidade escolhida: ajusta e avisa
        const clamped =
          after.soldOut || after.max === null || quantity <= after.max
            ? null
            : clampQuantity(quantity, after)

        setInCart((map) => ({ ...map, [variant.id]: nowInCart }))
        setQuantity(clamped?.value ?? (after.soldOut ? after.min : quantity))
        setNotice(clamped && clampNotice(clamped, after))
        toast.success("Adicionado ao carrinho.")
        notifyCartUpdated()
      } else {
        setNotice(result.message)
        toast.error(result.message)
      }
    })
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-2xl font-bold break-words">{title}</h1>
        {measure && <p className="text-muted-foreground">{measure}</p>}
        <div className="flex flex-wrap items-baseline gap-x-2">
          <Price
            amount={variant.price}
            wholesaleAmount={state.activeTier?.unitAmount}
            currencyCode={STORE_CURRENCY}
            locale={STORE_LOCALE}
          />
          <span className="text-sm text-muted-foreground">por caixa</span>
        </div>
      </div>

      {variants.length > 1 && (
        <VariantPicker
          options={current.map((option) => {
            const optionState = stateOf(option, 1)

            return {
              id: option.id,
              title: option.title,
              soldOut: optionState.soldOut && !optionState.heldInCart,
            }
          })}
          selectedId={variant.id}
          onSelect={selectVariant}
          disabled={pending}
        />
      )}

      <div className="flex flex-col gap-3">
        {!state.soldOut && (
          <div
            className="flex flex-col gap-2"
            onChange={(event) => {
              typed.current = (event.target as HTMLInputElement).value
            }}
            onBlur={confirmTyped}
            onKeyDown={(event) => {
              if (event.key === "Enter") confirmTyped()
            }}
          >
            <span className="text-sm font-medium">Quantidade (caixas)</span>
            <QuantitySelector
              key={variant.id}
              value={quantity}
              min={state.min}
              step={state.step}
              max={state.max}
              pending={pending}
              onChange={(next) => apply(typed.current ?? next)}
            />
          </div>
        )}
        <p
          role="status"
          aria-live="polite"
          className={cn(
            "min-h-5 text-sm font-medium",
            state.heldInCart ? "text-foreground" : "text-destructive"
          )}
        >
          {state.heldInCart
            ? `Você já tem ${variant.inCart} caixas no carrinho. Não há mais disponível.`
            : notice}
        </p>

        <Button
          size="lg"
          className="w-full"
          disabled={state.soldOut || pending}
          onClick={add}
        >
          {state.soldOut && !state.heldInCart
            ? "Esgotado"
            : pending
            ? "Adicionando…"
            : "Adicionar ao carrinho"}
        </Button>
        {!state.soldOut && (
          <p className="text-sm text-muted-foreground tabular-nums">
            Total estimado:{" "}
            <span className="font-heading font-bold text-foreground">
              {money(state.totalEstimate)}
            </span>{" "}
            ({quantity} caixas)
          </p>
        )}
      </div>

      {tiers.length > 0 && (
        <div className="flex flex-col gap-3">
          {!state.soldOut && (
            <WholesaleProgress
              tiers={tiers}
              quantity={quantity}
              currencyCode={STORE_CURRENCY}
              locale={STORE_LOCALE}
            />
          )}
          <WholesaleTierTable
            tiers={tiers}
            currencyCode={STORE_CURRENCY}
            locale={STORE_LOCALE}
            activeQuantity={state.soldOut ? undefined : quantity}
          />
        </div>
      )}

      {variant.spec && <SpecsTable spec={variant.spec} />}
    </div>
  )
}
