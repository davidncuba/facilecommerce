"use client"

import { cn } from "@facilecommerce/ui/lib/utils"

export type PickerOption = { id: string; title: string; soldOut: boolean }

/** Escolha da variante (cor, visor), como um grupo de opções. */
export default function VariantPicker({
  options,
  selectedId,
  onSelect,
  disabled = false,
}: {
  options: PickerOption[]
  selectedId: string
  onSelect: (id: string) => void
  disabled?: boolean
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">Variante</legend>
      <div
        role="radiogroup"
        aria-label="Variante"
        className="flex flex-wrap gap-2"
      >
        {options.map((option) => {
          const selected = option.id === selectedId

          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={disabled}
              onClick={() => onSelect(option.id)}
              className={cn(
                "min-h-11 rounded-md border px-3 py-2 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50",
                selected
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background hover:bg-muted",
                option.soldOut && !selected && "text-muted-foreground"
              )}
            >
              {option.title}
              {option.soldOut && (
                <span className="ml-1 text-xs font-normal">(Esgotado)</span>
              )}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}
