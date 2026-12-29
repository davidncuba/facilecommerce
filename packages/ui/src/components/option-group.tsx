"use client"

import * as React from "react"
import { cn } from "@facilecommerce/ui/lib/utils"
import { RadioGroup } from "radix-ui"

export type Option = { value: string; label: string; disabled?: boolean }

function OptionGroup({
  label,
  options,
  value,
  onValueChange,
  className,
}: {
  label: string
  options: readonly Option[]
  value: string
  onValueChange: (value: string) => void
  className?: string
}) {
  const id = React.useId()

  return (
    <div data-slot="option-group" className={cn("flex flex-col gap-2", className)}>
      <p id={id} className="text-sm font-medium">
        {label}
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
            className="min-h-10 grow rounded-md border border-input bg-card px-4 py-2 text-sm font-medium text-card-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-foreground data-[state=checked]:bg-foreground data-[state=checked]:text-background forced-colors:data-[state=checked]:bg-[Highlight] forced-colors:data-[state=checked]:text-[HighlightText] forced-colors:data-[state=checked]:forced-color-adjust-none"
          >
            {option.label}
          </RadioGroup.Item>
        ))}
      </RadioGroup.Root>
    </div>
  )
}

export { OptionGroup }
