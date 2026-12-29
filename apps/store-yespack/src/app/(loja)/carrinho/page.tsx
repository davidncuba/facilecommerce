import { Metadata } from "next"
import Link from "next/link"

import { Button } from "@facilecommerce/ui/components/button"
import type { WholesaleTier } from "@facilecommerce/ui/lib/wholesale"
import { retrieveCart } from "@lib/data/cart"
import { listProducts } from "@lib/data/products"
import { STORE_COUNTRY } from "@lib/yespack/region-constants"
import { getProductSpecs, type VariantSpecView } from "@lib/yespack/specs"
import { quantityInCart, variantAvailable } from "@lib/yespack/stock"
import { getVariantStock } from "@lib/yespack/variant-stock"
import { getVariantTiers } from "@lib/yespack/wholesale"
import CartLine, { type CartLineItem } from "@modules/yespack/cart/cart-line"
import CartTotals from "@modules/yespack/cart/cart-totals"
import CouponForm from "@modules/yespack/cart/coupon-form"
import { lineMax } from "@modules/yespack/cart/line-max"
import { basePrice } from "@modules/yespack/catalog/product-card-data"
import { withBaseTier } from "@modules/yespack/product/buy-state"

export const metadata: Metadata = {
  title: "Carrinho",
  description: "Os produtos que você escolheu na Yespack.",
  alternates: { canonical: "/carrinho" },
  robots: { index: false },
}

// O carrinho é de cada visitante (cookie): nunca pré-renderizar.
export const dynamic = "force-dynamic"

const unique = (values: (string | null | undefined)[]) => [
  ...new Set(values.filter((value): value is string => Boolean(value))),
]

const merge = <V,>(maps: Map<string, V>[]) =>
  new Map(maps.flatMap((map) => [...map]))

// Cada leitura que falha deixa a página de pé: sem faixas não há barra de
// atacado, sem especificações vale mínimo e passo 1, e sem o estoque fresco
// não há teto (o servidor recusa o que passar do estoque de qualquer jeito).
const loadTiers = (variantIds: string[]) =>
  getVariantTiers(variantIds).catch((error: unknown) => {
    console.error("[carrinho] faixas de atacado indisponíveis:", error)
    return new Map<string, WholesaleTier[]>()
  })

const loadSpecs = (productIds: string[]) =>
  Promise.all(
    productIds.map((id) =>
      getProductSpecs(id).catch((error: unknown) => {
        console.error(`[carrinho] especificações do produto ${id}:`, error)
        return new Map<string, VariantSpecView>()
      })
    )
  ).then(merge)

const loadStock = (productIds: string[]) =>
  Promise.all(
    productIds.map((id) =>
      getVariantStock(id).catch((error: unknown) => {
        console.error(`[carrinho] estoque do produto ${id}:`, error)
        return new Map<string, number | null>()
      })
    )
  ).then(merge)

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

function EmptyCart() {
  return (
    <div className="content-container flex flex-col items-start gap-4 py-10">
      <h1 className="font-heading text-2xl font-bold">Carrinho</h1>
      <p className="text-muted-foreground">Seu carrinho está vazio.</p>
      <Button asChild>
        <Link href="/produtos">Ver produtos</Link>
      </Button>
    </div>
  )
}

export default async function Carrinho() {
  // `retrieveCart` devolve `null` sem carrinho e também quando a leitura falha.
  const cart = await retrieveCart()
  const items = [...(cart?.items ?? [])].sort(
    (a, b) =>
      new Date(a.created_at ?? 0).getTime() -
      new Date(b.created_at ?? 0).getTime()
  )

  if (!cart || items.length === 0) {
    return <EmptyCart />
  }

  const productIds = unique(items.map((item) => item.product_id))
  const [tiers, specs, stock, prices] = await Promise.all([
    loadTiers(unique(items.map((item) => item.variant_id))),
    loadSpecs(productIds),
    loadStock(productIds),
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
      max: lineMax({
        available: stock.has(variantId)
          ? stock.get(variantId) ?? null
          : variantAvailable(item.variant ?? {}),
        otherLines: quantityInCart(cart, variantId) - item.quantity,
        min: spec?.minQuantity ?? 1,
        step: spec?.stepQuantity ?? 1,
      }),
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

  return (
    <div className="content-container flex flex-col gap-6 py-6 lg:py-10">
      <h1 className="font-heading text-2xl font-bold">Carrinho</h1>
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
            key={items.map((item) => `${item.id}:${item.quantity}`).join()}
            codes={codes}
          />
          <CartTotals
            subtotal={cart.item_subtotal ?? 0}
            discount={cart.discount_total ?? 0}
            blocked={blocked}
          />
        </aside>
      </div>
    </div>
  )
}
