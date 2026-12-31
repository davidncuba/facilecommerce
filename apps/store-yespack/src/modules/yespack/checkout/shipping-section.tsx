"use client"

import { Button } from "@facilecommerce/ui/components/button"
import type { FreightView } from "@lib/data/freight"
import FreightOptionLabel, {
  canRetryFreight,
  FREIGHT_MESSAGES,
  FREIGHT_RETRY,
} from "@modules/yespack/freight/freight-option"
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"

import { saveShippingAction } from "./actions"
import {
  ContinueButton,
  RadioGroup,
  Section,
  SectionError,
  useSectionSave,
  type SectionState,
} from "./section"

const NO_ADDRESS =
  "Não há entrega para este endereço. Confira o CEP na seção Entrega."
const CHOOSE = "Escolha uma opção de frete."

/** 4 Frete: as opções cotadas, com preço e prazo. */
export default function ShippingSection({
  state,
  freight,
  initialOptionId,
  onSaved,
  onEdit,
  editDisabled,
}: {
  state: SectionState
  freight: FreightView
  initialOptionId: string | null
  onSaved: () => void
  onEdit: () => void
  editDisabled?: boolean
}) {
  const router = useRouter()
  const [picked, setPicked] = useState<string | null>(null)
  const [localError, setLocalError] = useState<string | null>(null)
  const [retrying, startRetry] = useTransition()
  const { pending, message, save } = useSectionSave(onSaved)
  const options = freight.status === "ok" ? freight.options : []
  const find = (id: string | null) =>
    options.find((option) => option.shippingOptionId === id)
  // As opções mudam quando o servidor recota: a escolha que saiu não vale.
  const chosen =
    find(picked) ??
    find(initialOptionId) ??
    (options.length === 1 ? options[0] : undefined)

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!chosen) {
      setLocalError(CHOOSE)
      return
    }

    setLocalError(null)
    save(() => saveShippingAction(chosen.shippingOptionId))
  }

  return (
    <Section
      step={4}
      title="Frete"
      state={state}
      onEdit={onEdit}
      editDisabled={editDisabled}
      summary={chosen && <FreightOptionLabel option={chosen} />}
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {freight.status === "ok" ? (
          <RadioGroup
            name="shipping_option"
            legend="Opção de entrega"
            options={options.map(
              (option) =>
                [
                  option.shippingOptionId,
                  <FreightOptionLabel
                    key={option.shippingOptionId}
                    option={option}
                  />,
                ] as const
            )}
            value={chosen?.shippingOptionId ?? ""}
            onChange={setPicked}
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            {freight.status === "no_address"
              ? NO_ADDRESS
              : FREIGHT_MESSAGES[freight.status]}
          </p>
        )}
        {canRetryFreight(freight.status) && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start"
            disabled={retrying}
            onClick={() => startRetry(() => router.refresh())}
          >
            {FREIGHT_RETRY}
          </Button>
        )}
        <SectionError message={localError ?? message} />
        <ContinueButton pending={pending} disabled={options.length === 0} />
      </form>
    </Section>
  )
}
