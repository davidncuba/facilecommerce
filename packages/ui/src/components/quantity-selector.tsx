"use client"

import * as React from "react"
import { Button } from "@facilecommerce/ui/components/button"
import { Input } from "@facilecommerce/ui/components/input"
import { labelsFor } from "@facilecommerce/ui/lib/labels"
import { cn } from "@facilecommerce/ui/lib/utils"
import { normalizeQuantity } from "@facilecommerce/ui/lib/wholesale"
import { Minus, Plus } from "lucide-react"

function QuantitySelector({
  value,
  min,
  step,
  onChange,
  max,
  pending = false,
  locale = "pt-BR",
  className,
}: {
  value: number
  min: number
  step: number
  onChange: (value: number) => void
  /** Teto (estoque); o efetivo é o maior múltiplo de `step` até ele. */
  max?: number | null
  /** Alteração em andamento: desliga os controles. */
  pending?: boolean
  /** Idioma dos rótulos e do número digitado. */
  locale?: string
  className?: string
}) {
  const labels = labelsFor(locale)
  // texto em edição; só é normalizado ao confirmar (blur ou Enter)
  const [draft, setDraft] = React.useState<string | null>(null)
  const normalize = (raw: unknown) => 
    normalizeQuantity(raw, { min, step, locale })
  // o teto só vale para o que o usuário faz aqui: um valor de fora acima dele
  // continua visível, para quem controla avisar antes de reduzir
  const current = normalize(value)
  const ceiling =
    max == null ? Infinity : Math.max(Math.floor(max / step) * step, normalize(0))
  const clamp = (raw: unknown) => Math.min(normalize(raw), ceiling)

  // quem controla o valor não pode ficar com um número diferente do exibido
  React.useEffect(() => {
    if (!pending && current !== value) onChange(current)
  }, [value, current, pending])

  const update = (raw: unknown) => {
    if (pending) return
    const next = clamp(raw)
    setDraft(null)
    if (next !== value) onChange(next)
  }

  const commit = () => {
    if (draft !== null) update(draft)
  }

  return (
    <div
      data-slot="quantity-selector"
      aria-busy={pending || undefined}
      className={cn("inline-flex items-center gap-2", className)}
    >
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label={labels.decreaseQuantity}
        disabled={pending || clamp(current - step) >= current}
        onClick={() => update(current - step)}
      >
        <Minus aria-hidden />
      </Button>
      <Input
        type="text"
        inputMode="numeric"
        aria-label={labels.quantity}
        className="w-20 text-center tabular-nums"
        value={draft ?? String(current)}
        disabled={pending}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return
          event.preventDefault()
          commit()
        }}
      />
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label={labels.increaseQuantity}
        disabled={pending || current >= ceiling}
        onClick={() => update(current + step)}
      >
        <Plus aria-hidden />
      </Button>
    </div>
  )
}

export { QuantitySelector }
