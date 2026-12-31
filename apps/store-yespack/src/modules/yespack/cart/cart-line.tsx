"use client"

import { Badge } from "@facilecommerce/ui/components/badge"
import { Button } from "@facilecommerce/ui/components/button"
import { QuantitySelector } from "@facilecommerce/ui/components/quantity-selector"
import { WholesaleProgress } from "@facilecommerce/ui/components/wholesale-progress"
import { formatMoney } from "@facilecommerce/ui/lib/money"
import type { WholesaleTier } from "@facilecommerce/ui/lib/wholesale"
import { notifyCartUpdated } from "@lib/util/cart-events"
import { clearLinePending, markLinePending } from "@lib/yespack/cart-pending"
import { hasWholesale } from "@lib/yespack/cart-messages"
import { measureLabel } from "@lib/yespack/measure"
import { clampNotice, clampQuantity } from "@lib/yespack/quantity"
import { STORE_CURRENCY, STORE_LOCALE } from "@lib/yespack/region-constants"
import type { VariantSpecView } from "@lib/yespack/specs"
import { HttpTypes } from "@medusajs/types"
import { Package } from "lucide-react"
import Image from "next/image"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState, useTransition } from "react"

import { removeLineAction, updateLineAction } from "./actions"
import { failedAction } from "./failed-action"

/** Campos da linha que a página passa ao cliente. */
export type CartLineItem = Pick<
  HttpTypes.StoreCartLineItem,
  | "id"
  | "product_title"
  | "product_handle"
  | "variant_title"
  | "thumbnail"
  | "quantity"
  | "unit_price"
  | "total"
  | "metadata"
>

const SOLD_OUT = "Esgotado"

/**
 * Pausa nos cliques de + e − antes de salvar: quatro cliques seguidos viram
 * uma gravação e uma cotação de frete.
 */
export const QUANTITY_PAUSE_MS = 1000

const money = (amount: number) =>
  formatMoney(amount, STORE_CURRENCY, STORE_LOCALE)

/**
 * Linha do carrinho. O preço é o que o Medusa cobrou (`unit_price` e
 * `total`); a quantidade respeita mínimo, múltiplo e estoque, e o servidor
 * tem a última palavra.
 */
export default function CartLine({
  item,
  spec,
  tiers,
  max,
}: {
  item: CartLineItem
  /** `null` quando as especificações não vieram: mínimo e passo 1. */
  spec: VariantSpecView | null
  /** Faixas com a faixa base na frente (`withBaseTier`). */
  tiers: WholesaleTier[]
  /** Máximo vendável da linha; `null` sem limite. */
  max: number | null
}) {
  const router = useRouter()
  const rules = {
    min: spec?.minQuantity ?? 1,
    step: spec?.stepQuantity ?? 1,
    max,
  }

  const [quantity, setQuantity] = useState(item.quantity)
  // a quantidade que veio do servidor: quando muda, a linha acompanha
  const [synced, setSynced] = useState(item.quantity)
  const [notice, setNotice] = useState<string | null>(null)
  const [updating, startUpdate] = useTransition()
  const [removing, startRemove] = useTransition()
  // o texto que o cliente digitou: o seletor só entrega o valor já ajustado
  const typed = useRef<string | null>(null)
  // quantidade do servidor cujo ajuste automático já foi tentado
  const autoAdjusted = useRef<number | null>(null)

  if (item.quantity !== synced && !updating) {
    setSynced(item.quantity)
    setQuantity(item.quantity)
  }

  const done = () => {
    router.refresh()
    notifyCartUpdated()
  }

  // gravação esperando a pausa nos cliques
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const cancelPause = () => {
    if (timer.current !== null) {
      clearTimeout(timer.current)
      timer.current = null
    }
  }

  // Sem nada esperando nem salvando, a tela já é a do servidor.
  useEffect(() => {
    if (!updating && timer.current === null) {
      clearLinePending(item.id)
    }
  }, [updating, item.quantity, item.id])

  useEffect(
    () => () => {
      cancelPause()
      clearLinePending(item.id)
    },
    [item.id]
  )

  const save = (next: number) => {
    timer.current = null

    if (next === item.quantity) {
      clearLinePending(item.id)
      return
    }

    startUpdate(async () => {
      const response = await updateLineAction({
        lineId: item.id,
        quantity: next,
      }).catch(failedAction)

      if (response.ok) {
        done()
      } else {
        setQuantity(item.quantity)
        setNotice(response.message)
        clearLinePending(item.id)
      }
    })
  }

  /** `pause`: clique em + ou −, que espera os próximos antes de salvar. */
  const change = (raw: unknown, pause = false) => {
    typed.current = null
    const result = clampQuantity(raw, rules)

    // Esgotada (o estoque não cobre o mínimo), o teto vira 0 e o Medusa trata
    // quantidade 0 como remoção: a linha sumiria sem aviso. Fica como está,
    // com o aviso, e Remover é a única saída.
    if (result.value < rules.min) {
      setNotice(SOLD_OUT)
      return
    }

    setNotice(clampNotice(result, rules))

    if (updating || (result.value === quantity && timer.current === null)) {
      return
    }

    setQuantity(result.value)
    cancelPause()
    markLinePending(item.id)

    if (pause) {
      timer.current = setTimeout(() => save(result.value), QUANTITY_PAUSE_MS)
    } else {
      save(result.value)
    }
  }

  // Quantidade que não cabe no mínimo ou no múltiplo (regra mudada depois, ou
  // carrinho de fora da loja): o seletor a ajusta assim que monta. O ajuste
  // passa pelo `change` com a quantidade original, para sair com o aviso.
  const fitted = clampQuantity(quantity, { ...rules, max: null })
  const fromSelector = (next: number) => {
    if (typed.current !== null) {
      change(typed.current)
      return
    }

    if (!fitted.adjusted || next !== fitted.value) {
      change(next, true)
      return
    }

    // Uma tentativa por quantidade do servidor: se ele recusar (estoque, rede),
    // o seletor pediria de novo sem fim; a mensagem do servidor fica na tela.
    // Também evita salvar duas vezes na montagem dupla do StrictMode.
    if (autoAdjusted.current === item.quantity) {
      return
    }

    autoAdjusted.current = item.quantity
    change(quantity)
  }

  const confirmTyped = () => {
    if (typed.current !== null) change(typed.current)
  }

  const remove = () => {
    if (removing) {
      return
    }

    cancelPause()

    startRemove(async () => {
      const response = await removeLineAction(item.id).catch(failedAction)

      if (response.ok) {
        done()
      } else {
        setNotice(response.message)
      }
    })
  }

  const href = item.product_handle ? `/produto/${item.product_handle}` : null
  const measure = spec && measureLabel(spec)
  const wholesale = hasWholesale(item) !== null
  // o estoque baixou depois de a linha entrar no carrinho
  const overStock = max !== null && quantity > max
  const title = item.product_title ?? "Produto"

  return (
    <li className="flex gap-4 border-b border-border py-5 last:border-b-0">
      <div className="size-20 shrink-0 overflow-hidden rounded-md bg-muted sm:size-24">
        {item.thumbnail ? (
          <Image
            src={item.thumbnail}
            alt={title}
            width={192}
            height={192}
            sizes="96px"
            className="size-full object-cover"
          />
        ) : (
          <div
            aria-hidden
            className="flex size-full items-center justify-center text-muted-foreground"
          >
            <Package className="size-6" />
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="font-heading font-bold break-words">
              {href ? (
                <Link href={href} className="hover:underline">
                  {title}
                </Link>
              ) : (
                title
              )}
            </h2>
            {item.variant_title && (
              <p className="text-sm text-muted-foreground">
                {item.variant_title}
              </p>
            )}
            {measure && (
              <p className="text-sm text-muted-foreground">{measure}</p>
            )}
          </div>
          <div className="flex flex-col gap-1 tabular-nums sm:items-end">
            <span className="font-heading text-lg font-bold">
              {money(item.total ?? item.unit_price * item.quantity)}
            </span>
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              {wholesale && <Badge variant="wholesale">atacado</Badge>}
              {money(item.unit_price)} por caixa
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            onChange={(event) => {
              typed.current = (event.target as HTMLInputElement).value
            }}
            onBlur={confirmTyped}
            onKeyDown={(event) => {
              if (event.key === "Enter") confirmTyped()
            }}
          >
            <QuantitySelector
              value={quantity}
              min={rules.min}
              step={rules.step}
              max={max}
              pending={updating || removing}
              onChange={fromSelector}
            />
          </div>
          <Button variant="ghost" size="sm" onClick={remove}>
            Remover
          </Button>
        </div>

        <p
          role="status"
          aria-live="polite"
          className="text-sm font-medium text-destructive empty:hidden"
        >
          {notice ??
            (overStock
              ? max === 0
                ? SOLD_OUT
                : `Disponível: ${max} caixas.`
              : null)}
        </p>

        <WholesaleProgress
          tiers={tiers}
          quantity={quantity}
          currencyCode={STORE_CURRENCY}
          locale={STORE_LOCALE}
        />
      </div>
    </li>
  )
}
