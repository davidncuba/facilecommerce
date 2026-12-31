"use client"

import { Button } from "@facilecommerce/ui/components/button"
import { Input } from "@facilecommerce/ui/components/input"
import {
  retrieveFreight,
  setCartPostalCodeAction,
  type FreightView,
} from "@lib/data/freight"
import { useCartPending } from "@lib/yespack/cart-pending"
import { saveShippingAction } from "@modules/yespack/checkout/actions"
import { onlyDigits } from "@modules/yespack/checkout/br-documents"
import { RadioGroup, SectionError } from "@modules/yespack/checkout/section"
import FreightOptionLabel, {
  canRetryFreight,
  FREIGHT_MESSAGES,
  FREIGHT_RETRY,
} from "@modules/yespack/freight/freight-option"
import { Loader2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useId, useRef, useState } from "react"

const FAILED = "Não foi possível salvar agora. Tente de novo."

function FreightSpinner({ label }: { label: string }) {
  return (
    <p
      role="status"
      className="flex items-center gap-2 text-sm text-muted-foreground"
    >
      <Loader2 aria-hidden="true" className="size-4 animate-spin" />
      {label}
    </p>
  )
}

/** `status` `loading` enquanto a cotação não volta; `null`, sem cotação. */
type Quote = FreightView | "loading" | null

/**
 * Cotação no carrinho: o CEP vai para o endereço de entrega (o checkout o traz
 * preenchido) e as opções aparecem com preço e prazo. Escolher é opcional.
 */
export default function CartFreight({
  cartId,
  initialCep,
  selected,
}: {
  cartId: string
  /** CEP que o carrinho já tem, ou `""`. */
  initialCep: string
  /** A entrega que o carrinho já tem, com o valor cobrado. */
  selected?: { id: string; amount: number }
}) {
  const router = useRouter()
  const inputId = useId()
  // Quantidade mudada e ainda não salva: a cotação na tela é de antes.
  const recalculating = useCartPending()
  const [cep, setCep] = useState(initialCep)
  // Só o CEP com que abriu: o que é salvo aqui já é cotado no envio.
  const [hasCep] = useState(() => onlyDigits(initialCep).length === 8)
  const [quote, setQuote] = useState<Quote>(hasCep ? "loading" : null)
  const [error, setError] = useState<string | null>(null)
  const [choice, setChoice] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  // Só a resposta da última cotação pedida vale.
  const latest = useRef(0)

  const load = useCallback(async () => {
    const request = ++latest.current
    const view = await retrieveFreight(cartId).catch(
      (): FreightView => ({ status: "unavailable", options: [] })
    )

    if (request === latest.current) {
      setQuote(view)
    }
  }, [cartId])

  useEffect(() => {
    if (hasCep) {
      void load()
    }
  }, [hasCep, load])

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    latest.current++
    setPending(true)
    setError(null)
    setChoice(null)
    setQuote(null)

    const result = await setCartPostalCodeAction(cep).catch(() => ({
      ok: false as const,
      message: FAILED,
    }))

    if (result.ok) {
      setQuote("loading")
      await load()
      // O endereço novo muda (ou tira) o frete dos totais.
      router.refresh()
    } else {
      setError(result.message)
    }

    setPending(false)
  }

  const retry = () => {
    setQuote("loading")
    void load()
  }

  const choose = async (optionId: string) => {
    setChoice(optionId)
    setError(null)
    setPending(true)

    const result = await saveShippingAction(optionId).catch(() => ({
      ok: false as const,
      message: FAILED,
    }))

    if (result.ok) {
      router.refresh()
    } else {
      setChoice(null)
      setError(result.message)
    }

    setPending(false)
  }

  const view = quote === "loading" || recalculating ? null : quote
  // Com outro preço na cotação, a escolha antiga não aparece marcada.
  const saved = view?.options.find(
    (option) =>
      option.shippingOptionId === selected?.id &&
      option.amount === selected?.amount
  )

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <form onSubmit={submit} noValidate className="flex flex-col gap-1.5">
        <label htmlFor={inputId} className="text-sm font-medium">
          CEP
        </label>
        <div className="flex gap-2">
          <Input
            id={inputId}
            autoComplete="postal-code"
            inputMode="numeric"
            maxLength={9}
            value={cep}
            onChange={(event) => setCep(event.target.value)}
          />
          <Button type="submit" variant="outline" disabled={pending}>
            Calcular
          </Button>
        </div>
      </form>
      {error && <SectionError message={error} />}
      {recalculating && quote !== null ? (
        <FreightSpinner label="Recalculando o frete…" />
      ) : (
        quote === "loading" && <FreightSpinner label="Calculando o frete…" />
      )}
      {view?.status === "ok" && (
        <RadioGroup
          name="cart_shipping_option"
          legend="Opção de entrega"
          options={view.options.map(
            (option) =>
              [
                option.shippingOptionId,
                <FreightOptionLabel
                  key={option.shippingOptionId}
                  option={option}
                />,
              ] as const
          )}
          value={choice ?? saved?.shippingOptionId ?? ""}
          onChange={choose}
        />
      )}
      {view && view.status !== "ok" && view.status !== "no_address" && (
        <p className="text-sm text-muted-foreground">
          {FREIGHT_MESSAGES[view.status]}
        </p>
      )}
      {view && canRetryFreight(view.status) && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={retry}
        >
          {FREIGHT_RETRY}
        </Button>
      )}
    </div>
  )
}
