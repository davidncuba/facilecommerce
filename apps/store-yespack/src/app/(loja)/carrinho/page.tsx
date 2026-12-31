import { Metadata } from "next"
import Link from "next/link"

import { Alert, AlertDescription } from "@facilecommerce/ui/components/alert"
import { Button } from "@facilecommerce/ui/components/button"
import type { WholesaleTier } from "@facilecommerce/ui/lib/wholesale"
import { retrieveCart } from "@lib/data/cart"
import { listProducts } from "@lib/data/products"
import { STORE_COUNTRY } from "@lib/yespack/region-constants"
import { loadLineRules } from "@lib/yespack/line-rules"
import { getVariantTiers } from "@lib/yespack/wholesale"
import CartFreight from "@modules/yespack/cart/cart-freight"
import CartLine, { type CartLineItem } from "@modules/yespack/cart/cart-line"
import CartTotals from "@modules/yespack/cart/cart-totals"
import CouponForm from "@modules/yespack/cart/coupon-form"
import { basePrice } from "@modules/yespack/catalog/product-card-data"
import { cartLineMax } from "@modules/yespack/checkout/readiness"
import { withBaseTier } from "@modules/yespack/product/buy-state"

export const metadata: Metadata = {
  title: "Carrinho",
  description: "Os produtos que você escolheu na Yespack.",
  alternates: { canonical: "/carrinho" },
  robots: { index: false },
}

// O carrinho é de cada visitante (cookie): nunca pré-renderizar.
export const dynamic = "force-dynamic"

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

// Quem volta de um pagamento ou de um pedido que não deu certo chega com
// `?error=`. Só estes valores mostram aviso; qualquer outro é ignorado.
const CART_ERRORS = new Map([
  ["payment_failed", "Não foi possível concluir o pagamento. Tente de novo."],
  ["order_failed", "Não foi possível criar o pedido. Tente de novo."],
])

function CartError({ code }: { code: string | string[] | undefined }) {
  const message = typeof code === "string" ? CART_ERRORS.get(code) : undefined

  if (!message) {
    return null
  }

  return (
    <Alert variant="destructive">
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  )
}

const unique = (values: (string | null | undefined)[]) => [
  ...new Set(values.filter((value): value is string => Boolean(value))),
]

// Cada leitura que falha deixa a página de pé: sem faixas não há barra de
// atacado (a ficha e o estoque seguem a mesma regra, em `loadLineRules`).
const loadTiers = (variantIds: string[]) =>
  getVariantTiers(variantIds).catch((error: unknown) => {
    console.error("[carrinho] faixas de atacado indisponíveis:", error)
    return new Map<string, WholesaleTier[]>()
  })

/** Preço base (quantidade 1) de cada variante, para a faixa base da barra. */
const loadBasePrices = (productIds: string[]) =>
  listProducts({
    countryCode: STORE_COUNTRY,
    queryParams: {
      id: productIds,
      limit: productIds.length,
      fields: "id,variants.id,*variants.calculated_price",
    },
  })
    .then(
      ({ response }) =>
        new Map(
          response.products.flatMap((product) =>
            (product.variants ?? []).map(
              (variant) => [variant.id, basePrice(variant)] as const
            )
          )
        )
    )
    .catch((error: unknown) => {
      console.error("[carrinho] preços base indisponíveis:", error)
      return new Map<string, number | null>()
    })

function EmptyCart({ error }: { error: string | string[] | undefined }) {
  return (
    <div className="content-container flex flex-col items-start gap-4 py-10">
      <h1 className="font-heading text-2xl font-bold">Carrinho</h1>
      <CartError code={error} />
      <p className="text-muted-foreground">Seu carrinho está vazio.</p>
      <Button asChild>
        <Link href="/produtos">Ver produtos</Link>
      </Button>
    </div>
  )
}

export default async function Carrinho(props: Props) {
  const { error } = await props.searchParams
  // `retrieveCart` devolve `null` sem carrinho e também quando a leitura falha.
  const cart = await retrieveCart()
  const items = [...(cart?.items ?? [])].sort(
    (a, b) =>
      new Date(a.created_at ?? 0).getTime() -
      new Date(b.created_at ?? 0).getTime()
  )

  if (!cart || items.length === 0) {
    return <EmptyCart error={error} />
  }

  const productIds = unique(items.map((item) => item.product_id))
  const [tiers, { specs, stock }, prices] = await Promise.all([
    loadTiers(unique(items.map((item) => item.variant_id))),
    loadLineRules(productIds, "carrinho"),
    loadBasePrices(productIds),
  ])

  const lines = items.map((item) => {
    const variantId = item.variant_id ?? ""
    const spec = specs.get(variantId) ?? null
    const price = prices.get(variantId) ?? null
    const line: CartLineItem = {
      id: item.id,
      product_title: item.product_title,
      product_handle: item.product_handle,
      variant_title: item.variant_title,
      thumbnail: item.thumbnail,
      quantity: item.quantity,
      unit_price: item.unit_price,
      total: item.total,
      metadata: item.metadata,
    }

    return {
      item: line,
      spec,
      tiers:
        price === null ? [] : withBaseTier(tiers.get(variantId) ?? [], price),
      // A mesma conta que libera o checkout.
      max: cartLineMax(cart, item, { stock, specs }),
    }
  })

  // O estoque é limite duro: com alguma linha acima dele (ou esgotada), o
  // checkout só recusaria depois. A linha já mostra o aviso em vermelho.
  const blocked = lines.some(
    ({ item, max }) => max !== null && item.quantity > max
  )

  const codes = unique(
    (cart.promotions ?? [])
      .filter((promotion) => !promotion.is_automatic)
      .map((promotion) => promotion.code)
  )

  const method = cart.shipping_methods?.at(-1)
  const chosen = method?.shipping_option_id
    ? { id: method.shipping_option_id, amount: method.amount }
    : undefined

  return (
    <div className="content-container flex flex-col gap-6 py-6 lg:py-10">
      <h1 className="font-heading text-2xl font-bold">Carrinho</h1>
      <CartError code={error} />
      <div className="grid gap-8 lg:grid-cols-[1fr_22rem] lg:items-start">
        <ul className="flex flex-col">
          {lines.map((line) => (
            <CartLine key={line.item.id} {...line} />
          ))}
        </ul>
        <aside
          aria-label="Resumo do pedido"
          className="flex flex-col gap-6 rounded-lg border border-border p-4 lg:sticky lg:top-24"
        >
          {/* As linhas mudaram: o aviso do último cupom já não vale. */}
          <CouponForm
            key={`coupon-${items.map((item) => `${item.id}:${item.quantity}`).join()}`}
            codes={codes}
          />
          {/* Linhas ou cupom mudaram: a cotação é outra. */}
          <CartFreight
            key={`freight-${[
              ...items.map((item) => `${item.id}:${item.quantity}`),
              ...codes,
            ].join()}`}
            cartId={cart.id}
            initialCep={cart.shipping_address?.postal_code ?? ""}
            selected={chosen}
          />
          <CartTotals
            subtotal={cart.item_subtotal ?? 0}
            discount={cart.discount_total ?? 0}
            shipping={method ? cart.shipping_total ?? 0 : null}
            blocked={blocked}
          />
        </aside>
      </div>
    </div>
  )
}
