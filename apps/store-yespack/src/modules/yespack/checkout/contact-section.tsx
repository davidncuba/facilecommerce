"use client"

import { Input } from "@facilecommerce/ui/components/input"
import { useId, useState } from "react"

import { saveContactAction } from "./actions"
import {
  ContinueButton,
  Field,
  Section,
  SectionError,
  invalid,
  useSectionSave,
  type SectionState,
} from "./section"

/** 1 Contato: e-mail (também o da nota) e telefone com DDD. */
export default function ContactSection({
  state,
  initial,
  onSaved,
  onEdit,
  editDisabled,
}: {
  state: SectionState
  initial: { email: string; phone: string }
  onSaved: () => void
  onEdit: () => void
  editDisabled?: boolean
}) {
  const baseId = useId()
  const [email, setEmail] = useState(initial.email)
  const [phone, setPhone] = useState(initial.phone)
  const { pending, message, errors, save } = useSectionSave(onSaved)

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    save(() => saveContactAction({ email, phone }))
  }

  return (
    <Section
      step={1}
      title="Contato"
      state={state}
      onEdit={onEdit}
      editDisabled={editDisabled}
      summary={
        <p>
          {email.trim()} · {phone.trim()}
        </p>
      }
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id={`${baseId}-email`} label="E-mail" error={errors.email}>
            <Input
              {...invalid(`${baseId}-email`, errors.email)}
              type="email"
              autoComplete="email"
              maxLength={254}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </Field>
          <Field
            id={`${baseId}-phone`}
            label="Telefone com DDD"
            error={errors.phone}
          >
            <Input
              {...invalid(`${baseId}-phone`, errors.phone)}
              type="tel"
              autoComplete="tel-national"
              inputMode="tel"
              maxLength={20}
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
          </Field>
        </div>
        <SectionError message={message} />
        <ContinueButton pending={pending} />
      </form>
    </Section>
  )
}
