"use client"

import { FORMA_DE_PAGAMENTO } from "./payment-copy"
import { RadioGroup, Section, type SectionState } from "./section"

/**
 * 5 Pagamento. Só há o Mercado Pago: a sessão é iniciada no botão "Pagar com
 * Mercado Pago", que leva o cliente para lá.
 */
export default function PaymentSection({ state }: { state: SectionState }) {
  return (
    <Section step={5} title="Pagamento" state={state}>
      <RadioGroup
        name="payment_method"
        legend="Forma de pagamento"
        options={[["mercadopago", FORMA_DE_PAGAMENTO]] as const}
        value="mercadopago"
        onChange={() => {}}
      />
    </Section>
  )
}
