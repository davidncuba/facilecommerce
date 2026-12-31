"use client"

import { Button } from "@facilecommerce/ui/components/button"
import { cn } from "@facilecommerce/ui/lib/utils"
import { useId, useState, useTransition } from "react"

import type { CheckoutActionResult } from "./actions"

const SAVE_FAILED = "Não foi possível salvar agora. Tente de novo."

/**
 * Como a seção aparece: aberta para editar, salva (resumo e "Editar") ou
 * travada até a anterior ser salva.
 */
export type SectionState = "editing" | "saved" | "locked"

export const controlClass =
  "h-10 w-full min-w-0 rounded-md border border-input bg-background px-3 py-1 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background aria-invalid:border-destructive md:text-sm"

/** Uma seção numerada do checkout. */
export function Section({
  step,
  title,
  state,
  summary,
  onEdit,
  editDisabled,
  children,
}: {
  step: number
  title: string
  state: SectionState
  /** O que foi salvo, mostrado com a seção fechada. */
  summary?: React.ReactNode
  onEdit?: () => void
  editDisabled?: boolean
  children: React.ReactNode
}) {
  const headingId = useId()

  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        "flex flex-col gap-4 rounded-lg border border-border p-4",
        state === "locked" && "text-muted-foreground"
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <h2
          id={headingId}
          className="flex items-center gap-3 font-heading text-lg font-bold"
        >
          <span
            aria-hidden
            className={cn(
              "flex size-7 shrink-0 items-center justify-center rounded-full text-sm",
              state === "locked"
                ? "border border-border"
                : "bg-foreground text-background"
            )}
          >
            {step}
          </span>
          {title}
        </h2>
        {state === "saved" && onEdit && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onEdit}
            disabled={editDisabled}
            aria-label={`Editar ${title.toLowerCase()}`}
          >
            Editar
          </Button>
        )}
      </div>
      {state === "editing" && children}
      {state === "saved" && summary && (
        <div className="min-w-0 break-words text-sm text-muted-foreground">
          {summary}
        </div>
      )}
    </section>
  )
}

/** Rótulo, campo e erro do campo. */
export function Field({
  id,
  label,
  error,
  hint,
  className,
  children,
}: {
  id: string
  label: string
  error?: string
  /** Aviso que não bloqueia (ex.: CEP não encontrado). */
  hint?: string | null
  className?: string
  children: React.ReactNode
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-medium text-foreground">
        {label}
      </label>
      {children}
      {error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!error && hint && (
        <p id={`${id}-hint`} role="status" className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  )
}

/** Atributos de acessibilidade do campo com erro. */
export const invalid = (id: string, error?: string) => ({
  id,
  "aria-invalid": error ? true : undefined,
  "aria-describedby": error ? `${id}-error` : undefined,
})

/** Escolha única com rádios nativos, em `fieldset` com legenda. */
export function RadioGroup<V extends string>({
  name,
  legend,
  options,
  value,
  onChange,
  error,
}: {
  name: string
  legend: string
  options: readonly (readonly [V, React.ReactNode])[]
  value: string
  onChange: (value: V) => void
  error?: string
}) {
  const errorId = `${useId()}-error`

  return (
    <fieldset
      className="flex min-w-0 flex-col gap-2"
      aria-describedby={error ? errorId : undefined}
    >
      <legend className="mb-1.5 text-sm font-medium text-foreground">
        {legend}
      </legend>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        {options.map(([option, label]) => (
          <label
            key={option}
            className="flex min-h-10 min-w-0 items-center gap-2 text-sm text-foreground"
          >
            <input
              type="radio"
              name={name}
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
              className="size-4 shrink-0 accent-primary"
            />
            {label}
          </label>
        ))}
      </div>
      {error && (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </fieldset>
  )
}

/** Mensagem da seção quando o servidor recusa ou a ação falha. */
export function SectionError({ message }: { message: string | null }) {
  return (
    <p role="alert" className="text-sm font-medium text-destructive empty:hidden">
      {message}
    </p>
  )
}

/** Botão que salva a seção e libera a próxima. */
export function ContinueButton({
  pending,
  disabled,
}: {
  pending: boolean
  /** Ainda não há o que salvar. */
  disabled?: boolean
}) {
  return (
    <Button type="submit" disabled={pending || disabled} className="self-start">
      {pending ? "Salvando…" : "Continuar"}
    </Button>
  )
}

/**
 * Envio de uma seção: trava enquanto salva, guarda a mensagem e os erros por
 * campo da recusa e chama `onSaved` quando o servidor aceita.
 */
export function useSectionSave(onSaved: () => void) {
  const [pending, startTransition] = useTransition()
  const [message, setMessage] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})

  const save = (action: () => Promise<CheckoutActionResult>) => {
    if (pending) {
      return
    }

    setMessage(null)
    startTransition(async () => {
      const result = await action().catch(
        (): CheckoutActionResult => ({ ok: false, message: SAVE_FAILED })
      )

      if (result.ok) {
        setErrors({})
        onSaved()
        return
      }

      setErrors(result.fields ?? {})
      setMessage(result.message)
    })
  }

  return { pending, message, errors, setErrors, save }
}
