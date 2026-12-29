"use client"

import { Alert, AlertDescription } from "@facilecommerce/ui/components/alert"
import { Button } from "@facilecommerce/ui/components/button"
import { Input } from "@facilecommerce/ui/components/input"
import { cn } from "@facilecommerce/ui/lib/utils"
import { parseQuantity } from "@facilecommerce/ui/lib/wholesale"
import { submitQuote } from "@lib/yespack/quote"
import {
  QUOTE_PURPOSES,
  validateQuote,
  type QuoteField,
  type QuoteFieldErrors,
  type QuoteInput,
  type QuotePurpose,
} from "@lib/yespack/quote-rules"
import { useEffect, useId, useRef, useState, useTransition } from "react"

const SUCCESS = "Recebemos seu pedido. Entraremos em contato em breve."
const GENERIC = "Não foi possível enviar agora. Tente de novo."

type Values = {
  name: string
  phone: string
  email: string
  company: string
  purpose: QuotePurpose | ""
  approx_measure: string
  quantity: string
  with_brand: "" | "sim" | "nao"
  desired_date: string
  message: string
  website: string
}

const EMPTY: Values = {
  name: "",
  phone: "",
  email: "",
  company: "",
  purpose: "",
  approx_measure: "",
  quantity: "",
  with_brand: "",
  desired_date: "",
  message: "",
  website: "",
}

// A ordem dos campos na tela, para levar o foco ao primeiro com erro.
const FIELD_ORDER: QuoteField[] = [
  "name",
  "phone",
  "email",
  "company",
  "purpose",
  "approx_measure",
  "quantity",
  "with_brand",
  "desired_date",
  "message",
]

const toInput = (values: Values): QuoteInput => ({
  name: values.name.trim(),
  phone: values.phone.trim(),
  email: values.email.trim(),
  company: values.company.trim(),
  purpose: values.purpose,
  approx_measure: values.approx_measure.trim(),
  // Aceita o formato pt-BR ("1.000" é mil); vazio vira NaN e cai na regra.
  quantity:
    values.quantity.trim() === "" ? NaN : parseQuantity(values.quantity),
  ...(values.with_brand ? { with_brand: values.with_brand === "sim" } : {}),
  desired_date: values.desired_date,
  message: values.message.trim(),
  website: values.website,
})

const controlClass =
  "h-10 w-full min-w-0 rounded-md border border-input bg-background px-3 py-1 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background aria-invalid:border-destructive md:text-sm"

function Field({
  id,
  label,
  error,
  children,
}: {
  id: string
  label: string
  error?: string
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-foreground">
        {label}
      </label>
      {children}
      {error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

/** Formulário de orçamento de Personalizadas. */
export default function QuoteForm() {
  const baseId = useId()
  const formRef = useRef<HTMLFormElement>(null)
  const [values, setValues] = useState<Values>(EMPTY)
  const [errors, setErrors] = useState<QuoteFieldErrors>({})
  const [notice, setNotice] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const [pending, startTransition] = useTransition()

  const successRef = useRef<HTMLDivElement>(null)

  // O formulário encolhe para a mensagem: sem isso ela ficaria fora da tela
  // de quem rolou até o botão.
  useEffect(() => {
    if (sent) {
      successRef.current?.focus({ preventScroll: true })
      successRef.current?.scrollIntoView?.({ block: "center" })
    }
  }, [sent])

  const id = (field: QuoteField) => `${baseId}-${field}`

  const set =
    (field: keyof Values) =>
    (
      event: React.ChangeEvent<
        HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
      >
    ) =>
      setValues((current) => ({ ...current, [field]: event.target.value }))

  const control = (field: QuoteField) => ({
    id: id(field),
    name: field,
    "aria-invalid": errors[field] ? true : undefined,
    "aria-describedby": errors[field] ? `${id(field)}-error` : undefined,
  })

  const focusFirstError = (found: QuoteFieldErrors) => {
    const first = FIELD_ORDER.find((field) => found[field])
    if (first) {
      formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus()
    }
  }

  const showErrors = (found: QuoteFieldErrors) => {
    setErrors(found)
    // Depois do render, para o campo já estar marcado como inválido.
    requestAnimationFrame(() => focusFirstError(found))
  }

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (pending) {
      return
    }

    const input = toInput(values)
    const found = validateQuote(input)
    setNotice(null)

    if (Object.keys(found).length > 0) {
      showErrors(found)
      return
    }

    setErrors({})
    startTransition(async () => {
      const result = await submitQuote(input).catch(
        () => ({ ok: false, message: GENERIC } as const)
      )

      if (result.ok) {
        setSent(true)
        return
      }

      setNotice(result.message)
      if ("fieldErrors" in result && result.fieldErrors) {
        showErrors(result.fieldErrors)
      }
    })
  }

  if (sent) {
    return (
      <Alert
        ref={successRef}
        variant="success"
        role="status"
        tabIndex={-1}
        className="scroll-mt-32 outline-none"
      >
        <AlertDescription>{SUCCESS}</AlertDescription>
      </Alert>
    )
  }

  return (
    <form
      ref={formRef}
      onSubmit={submit}
      noValidate
      className="relative flex flex-col gap-5"
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id={id("name")} label="Nome*" error={errors.name}>
          <Input
            {...control("name")}
            autoComplete="name"
            maxLength={120}
            value={values.name}
            onChange={set("name")}
          />
        </Field>
        <Field
          id={id("phone")}
          label="Telefone / WhatsApp*"
          error={errors.phone}
        >
          <Input
            {...control("phone")}
            type="tel"
            autoComplete="tel"
            inputMode="tel"
            maxLength={30}
            value={values.phone}
            onChange={set("phone")}
          />
        </Field>
        <Field id={id("email")} label="E-mail*" error={errors.email}>
          <Input
            {...control("email")}
            type="email"
            autoComplete="email"
            maxLength={254}
            value={values.email}
            onChange={set("email")}
          />
        </Field>
        <Field
          id={id("company")}
          label="Empresa / confeitaria"
          error={errors.company}
        >
          <Input
            {...control("company")}
            autoComplete="organization"
            maxLength={120}
            value={values.company}
            onChange={set("company")}
          />
        </Field>
        <Field
          id={id("purpose")}
          label="Para que é a caixa?"
          error={errors.purpose}
        >
          <select
            {...control("purpose")}
            className={controlClass}
            value={values.purpose}
            onChange={set("purpose")}
          >
            <option value="">Selecione</option>
            {QUOTE_PURPOSES.map((purpose) => (
              <option key={purpose.value} value={purpose.value}>
                {purpose.label}
              </option>
            ))}
          </select>
        </Field>
        <Field
          id={id("approx_measure")}
          label="Medida aproximada"
          error={errors.approx_measure}
        >
          <Input
            {...control("approx_measure")}
            placeholder="ex.: 15×12×4 cm"
            maxLength={60}
            value={values.approx_measure}
            onChange={set("approx_measure")}
          />
        </Field>
        <Field id={id("quantity")} label="Quantidade*" error={errors.quantity}>
          <Input
            {...control("quantity")}
            type="text"
            inputMode="numeric"
            value={values.quantity}
            onChange={set("quantity")}
          />
        </Field>
        <Field
          id={id("desired_date")}
          label="Prazo desejado"
          error={errors.desired_date}
        >
          <Input
            {...control("desired_date")}
            type="date"
            value={values.desired_date}
            onChange={set("desired_date")}
          />
        </Field>
      </div>

      <fieldset
        className="flex flex-col gap-2"
        aria-describedby={
          errors.with_brand ? `${id("with_brand")}-error` : undefined
        }
      >
        <legend className="mb-1.5 text-sm font-medium text-foreground">
          Com sua marca?
        </legend>
        <div className="flex gap-6">
          {(
            [
              ["sim", "Sim"],
              ["nao", "Não"],
            ] as const
          ).map(([value, label], index) => (
            <label
              key={value}
              className="flex items-center gap-2 text-sm text-foreground"
            >
              <input
                type="radio"
                name="with_brand"
                // O foco do primeiro erro procura pelo name: fica no primeiro.
                id={index === 0 ? id("with_brand") : undefined}
                value={value}
                checked={values.with_brand === value}
                onChange={set("with_brand")}
                className="size-4 accent-primary"
              />
              {label}
            </label>
          ))}
        </div>
        {errors.with_brand && (
          <p
            id={`${id("with_brand")}-error`}
            className="text-sm text-destructive"
          >
            {errors.with_brand}
          </p>
        )}
      </fieldset>

      <Field id={id("message")} label="Mensagem" error={errors.message}>
        <textarea
          {...control("message")}
          rows={5}
          maxLength={2000}
          className={cn(controlClass, "h-auto py-2")}
          value={values.message}
          onChange={set("message")}
        />
      </Field>

      {/* Honeypot: fora da tela, do leitor de tela e do Tab. Só robô preenche. */}
      <div
        aria-hidden="true"
        className="absolute -left-[10000px] top-auto h-px w-px overflow-hidden"
      >
        <label htmlFor={`${baseId}-website`}>Não preencha este campo</label>
        <input
          id={`${baseId}-website`}
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={values.website}
          onChange={set("website")}
        />
      </div>

      {notice && (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}

      <p className="text-xs text-muted-foreground">* campos obrigatórios</p>

      <Button type="submit" disabled={pending} className="self-start">
        {pending ? "Enviando…" : "Enviar pedido"}
      </Button>
    </form>
  )
}
