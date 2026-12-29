"use client"

import { formatMoney } from "@facilecommerce/ui/lib/money"
import { STORE_CURRENCY, STORE_LOCALE } from "@lib/yespack/region-constants"
import { useState } from "react"

import { saveShippingAction } from "./actions"
import { leadTime, type ShippingChoice } from "./checkout-state"
import {
  ContinueButton,
  RadioGroup,
  Section,
  SectionError,
  useSectionSave,
  type SectionState,
} from "./section"

const NO_OPTIONS =
  "Não há entrega para este endereço. Confira o CEP na seção Entrega."
const LOAD_FAILED =
  "Não foi possível carregar as opções de frete. Recarregue a página."
const CHOOSE = "Escolha uma opção de frete."

const money = (amount: number) =>
  formatMoney(amount, STORE_CURRENCY, STORE_LOCALE)

function OptionLabel({
  option,
  productionDays,
}: {
  option: ShippingChoice
  productionDays: number
}) {
  const lead = leadTime(productionDays, option.deliveryDays)

  return (
    <span className="flex min-w-0 flex-col">
      <span className="font-medium">
        {option.name} — {money(option.amount)}
      </span>
      <span className="text-muted-foreground">
        Prazo: {lead.label} (produção {productionDays} + entrega{" "}
        {option.deliveryDays})
      </span>
    </span>
  )
}

/** 4 Frete: a opção de entrega e o prazo "produção + entrega". */
export default function ShippingSection({
  state,
  options,
  loadFailed = false,
  productionDays,
  initialOptionId,
  onSaved,
  onEdit,
  editDisabled,
}: {
  state: SectionState
  options: ShippingChoice[]
  /** As opções não carregaram (e não é que não haja entrega). */
  loadFailed?: boolean
  /** O maior prazo de produção entre as linhas (0 sem ficha). */
  productionDays: number
  initialOptionId: string | null
  onSaved: () => void
  onEdit: () => void
  editDisabled?: boolean
}) {
  const [optionId, setOptionId] = useState<string | null>(
    initialOptionId ?? (options.length === 1 ? options[0].id : null)
  )
  const [localError, setLocalError] = useState<string | null>(null)
  const { pending, message, save } = useSectionSave(onSaved)
  const chosen = options.find((option) => option.id === optionId) ?? null

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!chosen) {
      setLocalError(CHOOSE)
      return
    }

    setLocalError(null)
    save(() => saveShippingAction(chosen.id))
  }

  return (
    <Section
      step={4}
      title="Frete"
      state={state}
      onEdit={onEdit}
      editDisabled={editDisabled}
      summary={
        chosen && <OptionLabel option={chosen} productionDays={productionDays} />
      }
    >
      {loadFailed ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {LOAD_FAILED}
        </p>
      ) : options.length === 0 ? (
        <p className="text-sm text-muted-foreground">{NO_OPTIONS}</p>
      ) : (
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <RadioGroup
            name="shipping_option"
            legend="Opção de entrega"
            options={options.map(
              (option) =>
                [
                  option.id,
                  <OptionLabel
                    key={option.id}
                    option={option}
                    productionDays={productionDays}
                  />,
                ] as const
            )}
            value={optionId ?? ""}
            onChange={setOptionId}
          />
          <SectionError message={localError ?? message} />
          <ContinueButton pending={pending} />
        </form>
      )}
    </Section>
  )
}
