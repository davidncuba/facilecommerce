"use client"

import { Button } from "@facilecommerce/ui/components/button"
import { Loader2 } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"

import { notifyCartUpdated } from "@lib/util/cart-events"

import { syncPaymentAction } from "./actions"
import {
  AGUARDANDO_TEXTO,
  AGUARDANDO_TITULO,
  CONFIRMANDO,
  CONFIRMANDO_CURTO,
  NAO_ENCONTRADO,
  RECEBIDO,
  VOLTAR_AO_CARRINHO,
} from "./payment-copy"

// A rota de sync aceita 20 consultas por minuto por IP.
const APPROVED_INTERVAL = 5_000
const APPROVED_TIMEOUT = 60_000
const PENDING_INTERVAL = 10_000

/** `confirming` e `not_found` encerram a consulta, como `received`. */
type View = "waiting" | "received" | "confirming" | "not_found"

/**
 * A volta do Mercado Pago: consulta o backend até o carrinho virar pedido.
 * O resultado na URL só escolhe o texto e o ritmo, nunca é prova de pagamento.
 */
export default function PaymentReturn({
  result,
}: {
  result: "aprovado" | "pendente"
}) {
  const router = useRouter()
  const [view, setView] = useState<View>("waiting")
  const approved = result === "aprovado"

  useEffect(() => {
    let active = true
    let done = false
    let expired = false
    // A última resposta foi `none`: não há pagamento para este carrinho.
    let missing = false
    let next: ReturnType<typeof setTimeout> | undefined
    let deadline: ReturnType<typeof setTimeout> | undefined

    const stop = () => {
      done = true
      clearTimeout(next)
      clearTimeout(deadline)
    }

    const giveUp = () => setView(missing ? "not_found" : "confirming")

    if (approved) {
      deadline = setTimeout(() => {
        expired = true
        clearTimeout(next)
        giveUp()
      }, APPROVED_TIMEOUT)
    }

    const poll = async () => {
      // Falha de rede não é resposta: tenta de novo.
      const sync = await syncPaymentAction().catch(() => null)

      if (!active || done) {
        return
      }

      if (sync?.state === "placed") {
        stop()
        // O carrinho virou pedido e o cookie dele saiu: o contador do
        // cabeçalho (que não remonta na navegação) precisa recarregar.
        notifyCartUpdated()
        router.replace(
          `/pedido/${encodeURIComponent(sync.order_id)}/confirmado`
        )
        return
      }
      if (sync?.state === "received" || sync?.state === "no_cart") {
        stop()
        setView(sync.state === "received" ? "received" : "confirming")
        return
      }

      if (sync) {
        missing = sync.state === "none"
      }

      // Aprovado pode ainda não ter chegado ao backend: só desiste no prazo.
      if (missing && !approved) {
        stop()
        giveUp()
      } else if (expired) {
        giveUp()
      } else {
        next = setTimeout(
          poll,
          approved ? APPROVED_INTERVAL : PENDING_INTERVAL
        )
      }
    }

    void poll()

    return () => {
      active = false
      stop()
    }
  }, [approved, router])

  return (
    <div
      role="status"
      className="content-container flex flex-col items-center gap-4 py-16 text-center"
    >
      {view === "received" ? (
        <p className="max-w-prose font-medium">{RECEBIDO}</p>
      ) : view === "confirming" ? (
        <p className="max-w-prose font-medium">{CONFIRMANDO}</p>
      ) : view === "not_found" ? (
        <>
          <p className="max-w-prose font-medium">{NAO_ENCONTRADO}</p>
          <Button asChild>
            <Link href="/carrinho">{VOLTAR_AO_CARRINHO}</Link>
          </Button>
        </>
      ) : (
        <>
          {!approved && (
            <>
              <h1 className="font-heading text-2xl font-bold">
                {AGUARDANDO_TITULO}
              </h1>
              <p className="max-w-prose">{AGUARDANDO_TEXTO}</p>
            </>
          )}
          <Loader2
            aria-hidden="true"
            className="size-8 animate-spin text-muted-foreground"
          />
          {approved && <span className="sr-only">{CONFIRMANDO_CURTO}</span>}
        </>
      )}
    </div>
  )
}
