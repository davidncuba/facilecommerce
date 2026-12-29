import { Button } from "@facilecommerce/ui/components/button"
import type { ConfirmedOrder } from "@lib/data/order-confirmation"
import { fromMedusaAddress } from "@modules/yespack/checkout/address-form"
import CheckoutSummary from "@modules/yespack/checkout/checkout-summary"
import Link from "next/link"

type Address = NonNullable<ConfirmedOrder["order"]["shipping_address"]>

const formatCep = (cep: string) => cep.replace(/^(\d{5})(\d{3})$/, "$1-$2")

function ShippingAddress({ address }: { address: Address }) {
  const {
    street,
    number,
    complement,
    neighborhood,
    city,
    province,
    postal_code,
  } = fromMedusaAddress(address)
  const receiver = [address.first_name, address.last_name]
    .filter(Boolean)
    .join(" ")

  return (
    <address className="flex flex-col text-sm break-words not-italic">
      <span className="font-medium">{receiver}</span>
      {address.company && <span>{address.company}</span>}
      <span>{[street, number].filter(Boolean).join(", ")}</span>
      {complement && <span>{complement}</span>}
      <span>{neighborhood}</span>
      <span>
        {city}/{province}
      </span>
      <span>CEP {formatCep(postal_code)}</span>
    </address>
  )
}

/** O pedido recém-feito, com os valores que o Medusa gravou. */
export default function OrderConfirmed({ order, document }: ConfirmedOrder) {
  const shipping = order.shipping_methods?.[0]

  return (
    <div className="content-container flex max-w-2xl flex-col gap-6 py-6 lg:py-10">
      <header className="flex flex-col gap-2">
        <h1 className="font-heading text-2xl font-bold">Pedido confirmado</h1>
        <p className="text-lg font-medium tabular-nums">
          Pedido nº {order.display_id}
        </p>
        <p className="text-sm text-muted-foreground">
          Você vai receber a confirmação por e-mail
        </p>
        <p className="text-sm font-medium break-all">{order.email}</p>
      </header>

      <section className="rounded-lg border border-border p-4">
        {/* O pedido vem sem os cupons; o desconto deles já está nos valores. */}
        <CheckoutSummary cart={order} />
      </section>

      <section className="flex flex-col gap-3 rounded-lg border border-border p-4">
        <h2 className="font-heading text-lg font-bold">Entrega</h2>
        {shipping && <p className="text-sm">{shipping.name}</p>}
        {order.shipping_address && (
          <ShippingAddress address={order.shipping_address} />
        )}
        {document && (
          <dl className="flex flex-wrap gap-x-2 border-t border-border pt-3 text-sm tabular-nums">
            <dt className="text-muted-foreground">
              {document.type === "pj" ? "CNPJ" : "CPF"}
            </dt>
            <dd>{document.masked}</dd>
          </dl>
        )}
      </section>

      <Button asChild size="lg" className="w-full sm:w-auto sm:self-start">
        <Link href="/produtos">Continuar comprando</Link>
      </Button>
    </div>
  )
}
