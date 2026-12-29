"use client"

import * as React from "react"
import { cn } from "@facilecommerce/ui/lib/utils"
import { RadioGroup } from "radix-ui"

export type SwatchOption = {
  value: string
  label: string
  /** Cor da amostra: é dado do produto, não do tema. */
  hex: string
  disabled?: boolean
}

function SwatchPicker({
  label,
  options,
  value,
  onValueChange,
  className,
}: {
  label: string
  options: readonly SwatchOption[]
  value: string
  onValueChange: (value: string) => void
  className?: string
}) {
  const id = React.useId()
  const selected = options.find((option) => option.value === value)

  return (
    <div data-slot="swatch-picker" className={cn("flex flex-col gap-2", className)}>
      <p className="text-sm font-medium">
        <span id={id}>{label}</span>
        {selected && (
          <span className="font-normal text-muted-foreground">
            : {selected.label}
          </span>
        )}
      </p>
      <RadioGroup.Root
        aria-labelledby={id}
        value={value}
        onValueChange={onValueChange}
        className="flex flex-wrap gap-2"
      >
        {options.map((option) => (
          <RadioGroup.Item
            key={option.value}
            value={option.value}
            disabled={option.disabled}
            aria-label={option.label}
            title={option.label}
            className="relative flex size-10 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed data-[state=checked]:border-2 data-[state=checked]:border-foreground"
          >
            <span
              data-slot="swatch"
              aria-hidden
              className="size-7 rounded-full border border-input forced-color-adjust-none"
              style={{ backgroundColor: option.hex }}
            />
            {option.disabled && (
              // Risco com contorno claro: aparece sobre qualquer cor.
              <svg
                data-slot="unavailable"
                aria-hidden
                viewBox="0 0 40 40"
                className="absolute inset-0 size-full"
              >
                <path d="M6 34 34 6" strokeWidth="6" className="stroke-background" />
                <path d="M6 34 34 6" strokeWidth="2" className="stroke-foreground" />
              </svg>
            )}
          </RadioGroup.Item>
        ))}
      </RadioGroup.Root>
    </div>
  )
}

export { SwatchPicker }
