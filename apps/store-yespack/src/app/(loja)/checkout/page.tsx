import { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"

import { Button } from "@facilecommerce/ui/components/button"
import { retrieveCart } from "@lib/data/cart"
import { listCartShippingMethods } from "@lib/data/fulfillment"
import { loadLineRules } from "@lib/yespack/line-rules"
import CheckoutForm from "@modules/yespack/checkout/checkout-form"
import {
  checkoutInitial,
  shippingChoices,
} from "@modules/yespack/checkout/checkout-state"
import CheckoutSummary from "@modules/yespack/checkout/checkout-summary"
import { checkoutReadiness } from "@modules/yespack/checkout/readiness"

export const metadata: Metadata = {
  title: "Finalizar compra",
  robots: { index: false, follow: false },
}

// O carrinho é de cada visitante (cookie): nunca pré-renderizar.
export const dynamic = "force-dynamic"

// Os campos padrão do carrinho mais os endereços inteiros (o número e o bairro
// ficam no metadata do endereço, que não vem por padrão).
const CART_FIELDS =
  "*items, *region, *items.product, *items.variant, *items.thumbnail, *items.metadata, +items.total, *promotions, +shipping_methods.name, *shipping_address, *billing_address"

const BACK_TO_CART = "Voltar ao carrinho"

const unique = (values: (string | null | undefined)[]) => [
  ...new Set(values.filter((value): value is string => Boolean(value))),
]

export default async function Checkout() {
  // `retrieveCart` devolve `null` sem carrinho e também quando a leitura falha.
  const cart = await retrieveCart(undefined, CART_FIELDS)
  const items = cart?.items ?? []

  if (!cart || items.length === 0) {
    redirect("/carrinho")
  }

  const [{ specs, stock }, options] = await Promise.all([
    loadLineRules(unique(items.map((item) => item.product_id)), "checkout"),
    listCartShippingMethods(cart.id),
  ])

  // A mesma regra do `/carrinho`: com linha fora dela, nada de finalizar.
  const readiness = checkoutReadiness(cart, { stock, specs })

  if (!readiness.ready) {
    return (
      <div className="content-container flex flex-col items-start gap-4 py-10">
        <h1 className="font-heading text-2xl font-bold">Finalizar compra</h1>
        <p role="alert" className="font-medium text-destructive">
          {readiness.reason}
        </p>
        <Button asChild>
          <Link href="/carrinho">{BACK_TO_CART}</Link>
        </Button>
      </div>
    )
  }

  const choices = shippingChoices(options)
  const productionDays = Math.max(
    0,
    ...items.map(
      (item) => specs.get(item.variant_id ?? "")?.productionDays ?? 0
    )
  )

  return (
    <div className="content-container flex flex-col gap-6 py-6 lg:py-10">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="font-heading text-2xl font-bold">Finalizar compra</h1>
        <Link
          href="/carrinho"
          className="text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          {BACK_TO_CART}
        </Link>
      </div>
      <CheckoutForm
        initial={checkoutInitial(cart, choices)}
        shippingOptions={choices}
        // `null` é falha ao carregar; `[]`, sem entrega para o endereço.
        shippingLoadFailed={options === null}
        productionDays={productionDays}
        summary={<CheckoutSummary cart={cart} />}
      />
    </div>
  )
}
