"use client"

import * as React from "react"
import { Button } from "@facilecommerce/ui/components/button"
import { Input } from "@facilecommerce/ui/components/input"
import { cn } from "@facilecommerce/ui/lib/utils"
import { normalizeQuantity } from "@facilecommerce/ui/lib/wholesale"
import { Minus, Plus } from "lucide-react"

function QuantitySelector({
  value,
  min,
  step,
  onChange,
  className,
}: {
  value: number
  min: number
  step: number
  onChange: (value: number) => void
  className?: string
}) {
  // texto em edição; só é normalizado ao confirmar (blur ou Enter)
  const [draft, setDraft] = React.useState<string | null>(null)
  const normalize = (raw: unknown) => normalizeQuantity(raw, { min, step })
  const current = normalize(value)

  // quem controla o valor não pode ficar com um número diferente do exibido
  React.useEffect(() => {
    if (current !== value) onChange(current)
  }, [value, current])

  const update = (raw: unknown) => {
    const next = normalize(raw)
    setDraft(null)
    if (next !== value) onChange(next)
  }

  const commit = () => {
    if (draft !== null) update(draft)
  }

  return (
    <div
      data-slot="quantity-selector"
      className={cn("inline-flex items-center gap-2", className)}
    >
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label="Diminuir quantidade"
        disabled={normalize(current - step) >= current}
        onClick={() => update(current - step)}
      >
        <Minus aria-hidden />
      </Button>
      <Input
        type="text"
        inputMode="numeric"
        aria-label="Quantidade"
        className="w-20 text-center tabular-nums"
        value={draft ?? String(current)}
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
        aria-label="Aumentar quantidade"
        onClick={() => update(current + step)}
      >
        <Plus aria-hidden />
      </Button>
    </div>
  )
}

export { QuantitySelector }
