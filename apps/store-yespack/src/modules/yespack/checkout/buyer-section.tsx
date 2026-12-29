"use client"

import { Input } from "@facilecommerce/ui/components/input"
import { useId, useState } from "react"

import { saveBuyerAction } from "./actions"
import {
  ICMS_OPTIONS,
  type BuyerFormValues,
  type IcmsStatus,
} from "./buyer-form"
import {
  ContinueButton,
  Field,
  RadioGroup,
  Section,
  SectionError,
  invalid,
  useSectionSave,
  type SectionState,
} from "./section"

const TYPES = [
  ["pf", "Pessoa física"],
  ["pj", "Empresa"],
] as const

/** As três situações da NF-e, com os nomes que o cliente reconhece. */
export const ICMS_LABELS: Record<IcmsStatus, string> = {
  contribuinte: "Contribuinte",
  isento: "Contribuinte isento",
  nao_contribuinte: "Não contribuinte",
}

function summaryOf(form: BuyerFormValues) {
  if (form.type === "pf") {
    return `${form.name.trim()} · CPF ${form.document.trim()}`
  }

  const icms = form.icms ? ICMS_LABELS[form.icms] : ""
  const registration =
    form.icms === "contribuinte" ? ` (IE ${form.state_registration.trim()})` : ""

  return `${form.company_name.trim()} · CNPJ ${form.document.trim()} · ${icms}${registration} · recebe: ${form.name.trim()}`
}

/** 2 Comprador: pessoa física (CPF) ou empresa (CNPJ e situação no ICMS). */
export default function BuyerSection({
  state,
  initial,
  onSaved,
  onEdit,
  editDisabled,
}: {
  state: SectionState
  initial: BuyerFormValues
  onSaved: () => void
  onEdit: () => void
  editDisabled?: boolean
}) {
  const baseId = useId()
  const [form, setForm] = useState<BuyerFormValues>(initial)
  const { pending, message, errors, save } = useSectionSave(onSaved)
  const id = (field: string) => `${baseId}-${field}`

  const set =
    (field: "name" | "document" | "company_name" | "state_registration") =>
    (event: React.ChangeEvent<HTMLInputElement>) =>
      setForm((current) => ({ ...current, [field]: event.target.value }))

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    save(() => saveBuyerAction(form))
  }

  const pj = form.type === "pj"

  return (
    <Section
      step={2}
      title="Comprador"
      state={state}
      onEdit={onEdit}
      editDisabled={editDisabled}
      summary={<p>{summaryOf(form)}</p>}
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <RadioGroup
          name={id("type")}
          legend="A compra é para"
          options={TYPES}
          value={form.type}
          onChange={(type) => setForm((current) => ({ ...current, type }))}
          error={errors.type}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          {pj && (
            <>
              <Field id={id("document")} label="CNPJ" error={errors.document}>
                <Input
                  {...invalid(id("document"), errors.document)}
                  autoCapitalize="characters"
                  maxLength={18}
                  value={form.document}
                  onChange={set("document")}
                />
              </Field>
              <Field
                id={id("company_name")}
                label="Razão social"
                error={errors.company_name}
              >
                <Input
                  {...invalid(id("company_name"), errors.company_name)}
                  autoComplete="organization"
                  maxLength={150}
                  value={form.company_name}
                  onChange={set("company_name")}
                />
              </Field>
            </>
          )}
          <Field
            id={id("name")}
            label={pj ? "Nome de quem recebe" : "Nome completo"}
            error={errors.name}
          >
            <Input
              {...invalid(id("name"), errors.name)}
              autoComplete="name"
              maxLength={120}
              value={form.name}
              onChange={set("name")}
            />
          </Field>
          {!pj && (
            <Field id={id("document")} label="CPF" error={errors.document}>
              <Input
                {...invalid(id("document"), errors.document)}
                inputMode="numeric"
                maxLength={14}
                value={form.document}
                onChange={set("document")}
              />
            </Field>
          )}
        </div>

        {pj && (
          <>
            <RadioGroup
              name={id("icms")}
              legend="Situação no ICMS"
              options={ICMS_OPTIONS.map(
                (option) => [option, ICMS_LABELS[option]] as const
              )}
              value={form.icms}
              onChange={(icms) => setForm((current) => ({ ...current, icms }))}
              error={errors.icms}
            />
            {form.icms === "contribuinte" && (
              <Field
                id={id("state_registration")}
                label="Inscrição estadual"
                error={errors.state_registration}
                className="sm:max-w-xs"
              >
                <Input
                  {...invalid(id("state_registration"), errors.state_registration)}
                  inputMode="numeric"
                  maxLength={20}
                  value={form.state_registration}
                  onChange={set("state_registration")}
                />
              </Field>
            )}
          </>
        )}

        <SectionError message={message} />
        <ContinueButton pending={pending} />
      </form>
    </Section>
  )
}
