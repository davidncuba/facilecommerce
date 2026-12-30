"use client"

import { Loader2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"

import { syncPaymentAction } from "./actions"
import {
  AGUARDANDO_TEXTO,
  AGUARDANDO_TITULO,
  CONFIRMANDO,
  RECEBIDO,
} from "./payment-copy"

// A rota de sync aceita 20 consultas por minuto por IP.
const APPROVED_INTERVAL = 5_000
const APPROVED_TIMEOUT = 60_000
const PENDING_INTERVAL = 10_000

/** `final`: não há mais o que consultar. */
type View = "waiting" | "received" | "final"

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
    let stopped = false
    let next: ReturnType<typeof setTimeout> | undefined

    const stop = () => {
      stopped = true
      clearTimeout(next)
    }

    const deadline = approved
      ? setTimeout(() => {
          stop()
          setView("final")
        }, APPROVED_TIMEOUT)
      : undefined

    let active = true

    const poll = async () => {
      // Falha de rede não é resposta: tenta de novo.
      const sync = await syncPaymentAction().catch(() => null)

      if (!active) {
        return
      }

      if (sync?.state === "placed") {
        stop()
        clearTimeout(deadline)
        router.replace(
          `/pedido/${encodeURIComponent(sync.order_id)}/confirmado`
        )
      } else if (sync?.state === "received" || sync?.state === "none") {
        stop()
        clearTimeout(deadline)
        setView(sync.state === "received" ? "received" : "final")
      } else if (!stopped) {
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
      clearTimeout(deadline)
    }
  }, [approved, router])

  return (
    <div
      role="status"
      className="content-container flex flex-col items-center gap-4 py-16 text-center"
    >
      {view === "received" ? (
        <p className="max-w-prose font-medium">{RECEBIDO}</p>
      ) : view === "final" ? (
        <p className="max-w-prose font-medium">{CONFIRMANDO}</p>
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
        </>
      )}
    </div>
  )
}
