import { Metadata } from "next"
import { notFound } from "next/navigation"
import { cache } from "react"

import { retrieveCart } from "@lib/data/cart"
import { listProducts } from "@lib/data/products"
import { STORE_COUNTRY } from "@lib/yespack/region-constants"
import { getProductSpecs, type VariantSpecView } from "@lib/yespack/specs"
import { quantityInCart, variantAvailable } from "@lib/yespack/stock"
import { getVariantStock } from "@lib/yespack/variant-stock"
import { getVariantTiers } from "@lib/yespack/wholesale"
import { basePrice } from "@modules/yespack/catalog/product-card-data"
import BuyBox from "@modules/yespack/product/buy-box"
import type { BuyVariant } from "@modules/yespack/product/buy-state"
import Gallery, { type GalleryImage } from "@modules/yespack/product/gallery"
import type { WholesaleTier } from "@facilecommerce/ui/lib/wholesale"
import { HttpTypes } from "@medusajs/types"

type Props = { params: Promise<{ slug: string }> }

const findProduct = cache(
  async (handle: string): Promise<HttpTypes.StoreProduct | null> => {
    const {
      response: { products },
    } = await listProducts({
      countryCode: STORE_COUNTRY,
      queryParams: { handle, limit: 1 },
    })

    return products[0] ?? null
  }
)

/** Fotos sem repetir; a miniatura entra só se não estiver nas imagens. */
const galleryImages = (product: HttpTypes.StoreProduct): GalleryImage[] => {
  const urls = [
    ...(product.images ?? []).map((image) => image.url),
    product.thumbnail,
  ].filter((url): url is string => Boolean(url))

  return [...new Set(urls)].map((url, index) => ({
    url,
    alt: index === 0 ? product.title : `${product.title}, foto ${index + 1}`,
  }))
}

// Cada leitura que falha deixa a página de pé: sem faixas não há atacado, sem
// especificações vale mínimo e passo 1, e sem o estoque fresco fica o do
// catálogo (o servidor recusa o que passar do estoque de qualquer jeito).
const loadTiers = (ids: string[]) =>
  getVariantTiers(ids).catch((error: unknown) => {
    console.error("[produto] faixas de atacado indisponíveis:", error)
    return new Map<string, WholesaleTier[]>()
  })

const loadSpecs = (productId: string) =>
  getProductSpecs(productId).catch((error: unknown) => {
    console.error(`[produto] especificações do produto ${productId}:`, error)
    return new Map<string, VariantSpecView>()
  })

const loadStock = (productId: string) =>
  getVariantStock(productId).catch((error: unknown) => {
    console.error(`[produto] estoque do produto ${productId}:`, error)
    return null
  })

// Sem carrinho (ou sem conseguir lê-lo), nada é descontado do disponível.
const loadCart = () =>
  retrieveCart(undefined, "id,*items").catch((error: unknown) => {
    console.error("[produto] carrinho indisponível:", error)
    return null
  })

export async function generateMetadata(props: Props): Promise<Metadata> {
  const product = await findProduct((await props.params).slug)

  if (!product) {
    return {}
  }

  return {
    title: product.title,
    description: product.subtitle || product.description || undefined,
  }
}

export default async function ProdutoPage(props: Props) {
  const { slug } = await props.params
  const product = await findProduct(slug)

  if (!product) {
    notFound()
  }

  const productVariants = product.variants ?? []
  const [tiers, specs, stock, cart] = await Promise.all([
    loadTiers(productVariants.map((variant) => variant.id)),
    loadSpecs(product.id),
    loadStock(product.id),
    loadCart(),
  ])

  // Variante sem preço na região não tem como ser vendida.
  const variants = productVariants.flatMap((variant): BuyVariant[] => {
    const price = basePrice(variant)

    if (price === null) {
      return []
    }

    return [
      {
        id: variant.id,
        title: variant.title || product.title,
        price,
        available: stock?.has(variant.id)
          ? stock.get(variant.id) ?? null
          : variantAvailable(variant),
        inCart: quantityInCart(cart, variant.id),
        spec: specs.get(variant.id) ?? null,
        tiers: tiers.get(variant.id) ?? [],
      },
    ]
  })

  if (variants.length === 0) {
    notFound()
  }

  return (
    <div className="content-container grid gap-8 py-6 lg:grid-cols-2 lg:gap-12 lg:py-10">
      <Gallery images={galleryImages(product)} />
      <BuyBox title={product.title} variants={variants} />
    </div>
  )
}
