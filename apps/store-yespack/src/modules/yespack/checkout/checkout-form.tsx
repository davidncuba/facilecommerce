"use client"

import { Alert, AlertDescription } from "@facilecommerce/ui/components/alert"
import { Button } from "@facilecommerce/ui/components/button"
import type { FreightView } from "@lib/data/freight"
import { unstable_rethrow, useRouter } from "next/navigation"
import { startTransition, useEffect, useRef, useState } from "react"

import { payWithMercadoPagoAction, type CheckoutActionResult } from "./actions"
import AddressSection from "./address-section"
import BuyerSection from "./buyer-section"
import {
  firstUnsaved,
  type CheckoutInitial,
  type SavedSections,
  type SectionKey,
} from "./checkout-state"
import ContactSection from "./contact-section"
import { PAGAR } from "./payment-copy"
import PaymentSection from "./payment-section"
import type { SectionState } from "./section"
import ShippingSection from "./shipping-section"

const PAYMENT_FAILED = "Não foi possível concluir o pagamento. Tente de novo."

/**
 * O redirecionamento da action rejeita a chamada: a navegação já começou, não
 * há erro para mostrar.
 */
const failedToPay = (error: unknown): CheckoutActionResult | undefined => {
  try {
    unstable_rethrow(error)
  } catch {
    return undefined
  }
  return { ok: false, message: PAYMENT_FAILED }
}

/**
 * O checkout no cliente: as seções em ordem (cada uma libera a próxima quando
 * salva), o resumo que veio do servidor e "Pagar com Mercado Pago".
 */
export default function CheckoutForm({
  initial,
  freight,
  summary,
}: {
  initial: CheckoutInitial
  /** A cotação do carrinho, com as opções de entrega. */
  freight: FreightView
  /** Resumo com os valores do carrinho do servidor. */
  summary: React.ReactNode
}) {
  const router = useRouter()
  const [saved, setSaved] = useState<SavedSections>(initial.saved)
  // A seção salva que o cliente reabriu com "Editar"; sem ela, abre a
  // primeira que falta salvar.
  const [editing, setEditing] = useState<SectionKey | null>(null)
  const [placing, setPlacing] = useState(false)
  const [orderError, setOrderError] = useState<string | null>(null)
  // Trava síncrona: o segundo clique chega antes de o estado re-renderizar.
  const submitting = useRef(false)
  const errorRef = useRef<HTMLDivElement>(null)

  // O frete escolhido pode sair do carrinho (endereço novo) ou mudar de preço:
  // a seção volta a pedir a escolha quando a página recarrega os dados.
  const freightKey = `${initial.shippingOptionId}:${initial.saved.shipping}`
  const [syncedFreight, setSyncedFreight] = useState(freightKey)
  if (freightKey !== syncedFreight) {
    setSyncedFreight(freightKey)
    setSaved((current) => ({
      ...current,
      shipping: initial.saved.shipping,
    }))
  }

  useEffect(() => {
    if (orderError) {
      errorRef.current?.focus({ preventScroll: true })
      errorRef.current?.scrollIntoView?.({ block: "center" })
    }
  }, [orderError])

  // "Voltar" no Mercado Pago pode restaurar a página como ela saiu (bfcache),
  // com o botão travado.
  useEffect(() => {
    const unlock = (event: PageTransitionEvent) => {
      if (event.persisted) {
        submitting.current = false
        setPlacing(false)
      }
    }

    window.addEventListener("pageshow", unlock)
    return () => window.removeEventListener("pageshow", unlock)
  }, [])

  const current = editing ?? firstUnsaved(saved)
  const firstMissing = firstUnsaved(saved)

  const stateOf = (key: SectionKey): SectionState => {
    if (key === current) {
      return "editing"
    }
    if (saved[key]) {
      return "saved"
    }
    return "locked"
  }

  const savedSection = (key: SectionKey) => () => {
    // Frete e endereço mudam o resumo e as opções: o servidor manda de novo.
    // Na mesma transição, a seção só fecha com o resumo novo já na tela (sem o
    // "a escolher" piscando ao lado do frete salvo).
    startTransition(() => {
      setSaved((previous) => ({ ...previous, [key]: true }))
      setEditing(null)
      setOrderError(null)
      router.refresh()
    })
  }

  const edit = (key: SectionKey) => () => setEditing(key)

  const ready = current === null && firstMissing === null
  const common = (key: SectionKey) => ({
    state: stateOf(key),
    onSaved: savedSection(key),
    onEdit: edit(key),
    editDisabled: placing,
  })

  const place = async () => {
    if (submitting.current || !ready) {
      return
    }

    submitting.current = true
    setPlacing(true)
    setOrderError(null)

    const result: CheckoutActionResult | undefined =
      await payWithMercadoPagoAction().catch(failedToPay)

    // O servidor redireciona (Mercado Pago ou pedido) e o botão fica travado.
    if (result && !result.ok) {
      setOrderError(result.message)
      submitting.current = false
      setPlacing(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {orderError && (
        <Alert
          ref={errorRef}
          variant="destructive"
          tabIndex={-1}
          className="scroll-mt-32 outline-none"
        >
          <AlertDescription>{orderError}</AlertDescription>
        </Alert>
      )}
      <div className="grid min-w-0 gap-6 lg:grid-cols-[1fr_22rem] lg:items-start lg:gap-8">
        <div className="flex min-w-0 flex-col gap-4">
          <ContactSection
            {...common("contact")}
            initial={{ email: initial.email, phone: initial.phone }}
          />
          <BuyerSection {...common("buyer")} initial={initial.buyer} />
          <AddressSection
            {...common("address")}
            initial={{
              shipping: initial.shipping,
              billing: initial.billing,
              sameForBilling: initial.sameForBilling,
            }}
          />
          <ShippingSection
            {...common("shipping")}
            freight={freight}
            initialOptionId={initial.shippingOptionId}
          />
          <PaymentSection state={ready ? "editing" : "locked"} />
        </div>
        <aside
          aria-label="Resumo do pedido"
          className="flex min-w-0 flex-col gap-4 rounded-lg border border-border p-4 lg:sticky lg:top-24"
        >
          {summary}
          <Button
            type="button"
            size="lg"
            className="w-full"
            disabled={!ready || placing}
            aria-busy={placing || undefined}
            onClick={place}
          >
            {PAGAR}
          </Button>
          {!ready && (
            <p className="text-sm text-muted-foreground">
              Preencha as seções acima para finalizar.
            </p>
          )}
        </aside>
      </div>
    </div>
  )
}
