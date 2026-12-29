"use client"

import { RadioGroup, Section, type SectionState } from "./section"

/** O pagamento de teste do Medusa (`pp_system_default`), até a 3b. */
export const TEST_PAYMENT_LABEL = "Pagamento de teste"

/**
 * 5 Pagamento. Só há o pagamento de teste: a sessão é iniciada ao finalizar
 * o pedido.
 */
export default function PaymentSection({ state }: { state: SectionState }) {
  return (
    <Section step={5} title="Pagamento" state={state}>
      <RadioGroup
        name="payment_method"
        legend="Forma de pagamento"
        options={[["pp_system_default", TEST_PAYMENT_LABEL]] as const}
        value="pp_system_default"
        onChange={() => {}}
      />
    </Section>
  )
}
