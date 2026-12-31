"use client"

import { Input } from "@facilecommerce/ui/components/input"
import { useEffect, useId, useRef, useState } from "react"

import { lookupCepAction, saveAddressAction } from "./actions"
import {
  CEP_NOT_FOUND,
  UFS,
  fromMedusaAddress,
  type AddressFormValues,
  type CepLookupResult,
} from "./address-form"
import { onlyDigits } from "./br-documents"
import {
  ContinueButton,
  Field,
  Section,
  SectionError,
  controlClass,
  invalid,
  useSectionSave,
  type SectionState,
} from "./section"

/** Campos que a consulta de CEP preenche. */
const LOOKUP_FIELDS = ["street", "neighborhood", "city", "province"] as const

type LookupField = (typeof LOOKUP_FIELDS)[number]

type Found = Extract<CepLookupResult, { status: "found" }>["cep"]

const fromLookup = (cep: Found): Record<LookupField, string> => ({
  street: cep.street,
  neighborhood: cep.neighborhood,
  city: cep.city,
  province: cep.state.toUpperCase(),
})

/**
 * Aplica a consulta sem apagar o que o cliente digitou: cada campo só muda se
 * estiver vazio ou ainda tiver o valor da consulta anterior. O código IBGE
 * vale só com a cidade e a UF da consulta.
 */
export function applyLookup(
  form: AddressFormValues,
  previous: Partial<Record<LookupField, string>>,
  cep: Found
): AddressFormValues {
  const next = { ...form }
  const found = fromLookup(cep)

  for (const field of LOOKUP_FIELDS) {
    if (form[field] === "" || form[field] === previous[field]) {
      next[field] = found[field]
    }
  }

  // `found.province` já vem em maiúsculas, como a UF do formulário.
  next.ibge_code =
    next.city === found.city && next.province === found.province
      ? cep.ibge_code
      : ""

  return next
}

const formatAddress = (form: AddressFormValues) => {
  const complement = form.complement.trim() ? `, ${form.complement.trim()}` : ""
  const cep = onlyDigits(form.postal_code)

  return `${form.street.trim()}, ${form.number.trim()}${complement} – ${form.neighborhood.trim()}, ${form.city.trim()}/${form.province.trim().toUpperCase()} · CEP ${cep.slice(0, 5)}-${cep.slice(5)}`
}

/** Os campos de um endereço, com o preenchimento pelo CEP. */
function AddressFields({
  legend,
  prefix,
  values,
  onChange,
  errors,
}: {
  legend: string
  /** `shipping` ou `billing`: o prefixo dos erros por campo. */
  prefix: string
  values: AddressFormValues
  onChange: (update: (current: AddressFormValues) => AddressFormValues) => void
  errors: Record<string, string>
}) {
  const baseId = useId()
  const [lookup, setLookup] = useState<"idle" | "loading" | "not_found">(
    "idle"
  )
  // O que a última consulta preencheu, para a próxima saber o que é do cliente.
  const lookedUp = useRef<Partial<Record<LookupField, string>>>({})
  // A consulta em andamento: uma resposta de um CEP antigo é ignorada.
  const latest = useRef<string | null>(null)

  const id = (field: keyof AddressFormValues) => `${baseId}-${field}`
  const error = (field: keyof AddressFormValues) => errors[`${prefix}.${field}`]

  const runLookup = async (cep: string) => {
    latest.current = cep
    setLookup("loading")

    const result = await lookupCepAction(cep).catch(
      (): CepLookupResult => ({ status: "unavailable" })
    )

    if (latest.current !== cep) {
      return
    }

    if (result.status === "found") {
      const previous = lookedUp.current
      lookedUp.current = fromLookup(result.cep)
      onChange((current) => applyLookup(current, previous, result.cep))
    }

    // Fora do ar: o cliente digita, sem mensagem.
    setLookup(result.status === "not_found" ? "not_found" : "idle")
  }

  // O CEP digitado no carrinho chega sem rua: consulta ao abrir. Como na
  // digitação, o que já está preenchido fica.
  useEffect(() => {
    const digits = onlyDigits(values.postal_code)

    if (digits.length === 8 && !values.street && digits !== latest.current) {
      void runLookup(digits)
    }
    // Só na abertura: depois disso, quem consulta é a mudança do CEP.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const changeCep = (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value
    const digits = onlyDigits(value)
    onChange((current) => ({ ...current, postal_code: value }))

    if (digits.length === 8) {
      if (digits !== latest.current) {
        void runLookup(digits)
      }
    } else {
      latest.current = null
      setLookup("idle")
    }
  }

  const set =
    (field: Exclude<keyof AddressFormValues, "postal_code" | "ibge_code">) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      const value = event.target.value
      onChange((current) => ({
        ...current,
        [field]: value,
        // Cidade digitada à mão fica sem o código IBGE da consulta.
        ...(field === "city" || field === "province" ? { ibge_code: "" } : {}),
      }))
    }

  return (
    <fieldset className="flex min-w-0 flex-col gap-4">
      <legend className="sr-only">{legend}</legend>
      <div className="grid grid-cols-6 gap-4">
        <Field
          id={id("postal_code")}
          label="CEP"
          error={error("postal_code")}
          hint={
            lookup === "loading"
              ? "Buscando o endereço…"
              : lookup === "not_found"
                ? CEP_NOT_FOUND
                : null
          }
          className="col-span-6 sm:col-span-2"
        >
          <Input
            {...invalid(id("postal_code"), error("postal_code"))}
            autoComplete="postal-code"
            inputMode="numeric"
            maxLength={9}
            value={values.postal_code}
            onChange={changeCep}
          />
        </Field>
        <Field
          id={id("street")}
          label="Rua"
          error={error("street")}
          className="col-span-6 sm:col-span-4"
        >
          <Input
            {...invalid(id("street"), error("street"))}
            autoComplete="address-line1"
            maxLength={150}
            value={values.street}
            onChange={set("street")}
          />
        </Field>
        <Field
          id={id("number")}
          label="Número"
          error={error("number")}
          className="col-span-2"
        >
          <Input
            {...invalid(id("number"), error("number"))}
            maxLength={20}
            value={values.number}
            onChange={set("number")}
          />
        </Field>
        <Field
          id={id("complement")}
          label="Complemento (opcional)"
          className="col-span-4"
        >
          <Input
            id={id("complement")}
            autoComplete="address-line2"
            maxLength={100}
            value={values.complement}
            onChange={set("complement")}
          />
        </Field>
        <Field
          id={id("neighborhood")}
          label="Bairro"
          error={error("neighborhood")}
          className="col-span-6 sm:col-span-2"
        >
          <Input
            {...invalid(id("neighborhood"), error("neighborhood"))}
            maxLength={100}
            value={values.neighborhood}
            onChange={set("neighborhood")}
          />
        </Field>
        <Field
          id={id("city")}
          label="Cidade"
          error={error("city")}
          className="col-span-4 sm:col-span-3"
        >
          <Input
            {...invalid(id("city"), error("city"))}
            autoComplete="address-level2"
            maxLength={100}
            value={values.city}
            onChange={set("city")}
          />
        </Field>
        <Field
          id={id("province")}
          label="UF"
          error={error("province")}
          className="col-span-2 sm:col-span-1"
        >
          <select
            {...invalid(id("province"), error("province"))}
            autoComplete="address-level1"
            className={controlClass}
            value={values.province}
            onChange={set("province")}
          >
            <option value="">—</option>
            {UFS.map((uf) => (
              <option key={uf} value={uf}>
                {uf}
              </option>
            ))}
          </select>
        </Field>
      </div>
    </fieldset>
  )
}

/** 3 Entrega: endereço de entrega e, se for outro, o da nota. */
export default function AddressSection({
  state,
  initial,
  onSaved,
  onEdit,
  editDisabled,
}: {
  state: SectionState
  initial: {
    shipping: AddressFormValues
    billing: AddressFormValues
    sameForBilling: boolean
  }
  onSaved: () => void
  onEdit: () => void
  editDisabled?: boolean
}) {
  const checkboxId = useId()
  const [shipping, setShipping] = useState(initial.shipping)
  const [billing, setBilling] = useState(
    initial.sameForBilling ? fromMedusaAddress(null) : initial.billing
  )
  const [sameForBilling, setSameForBilling] = useState(initial.sameForBilling)
  const { pending, message, errors, save } = useSectionSave(onSaved)

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    save(() =>
      saveAddressAction({
        shipping,
        sameForBilling,
        ...(sameForBilling ? {} : { billing }),
      })
    )
  }

  return (
    <Section
      step={3}
      title="Entrega"
      state={state}
      onEdit={onEdit}
      editDisabled={editDisabled}
      summary={
        <div className="flex flex-col gap-1">
          <p>{formatAddress(shipping)}</p>
          <p>
            Nota:{" "}
            {sameForBilling
              ? "mesmo endereço da entrega"
              : formatAddress(billing)}
          </p>
        </div>
      }
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <AddressFields
          legend="Endereço de entrega"
          prefix="shipping"
          values={shipping}
          onChange={setShipping}
          errors={errors}
        />
        <label
          htmlFor={checkboxId}
          className="flex min-h-10 items-center gap-2 text-sm text-foreground"
        >
          <input
            id={checkboxId}
            type="checkbox"
            checked={sameForBilling}
            onChange={(event) => setSameForBilling(event.target.checked)}
            className="size-4 accent-primary"
          />
          Endereço da nota é o mesmo da entrega
        </label>
        {!sameForBilling && (
          <div className="flex flex-col gap-3">
            <h3 className="font-heading font-bold">Endereço da nota</h3>
            <AddressFields
              legend="Endereço da nota"
              prefix="billing"
              values={billing}
              onChange={setBilling}
              errors={errors}
            />
          </div>
        )}
        <SectionError message={message} />
        <ContinueButton pending={pending} />
      </form>
    </Section>
  )
}
