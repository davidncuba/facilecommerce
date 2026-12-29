import { Metadata } from "next"
import { notFound } from "next/navigation"
import { cache } from "react"

import { retrieveCart } from "@lib/data/cart"
import { listProducts } from "@lib/data/products"
import { getBaseURL } from "@lib/util/env"
import { isSoldOut } from "@lib/yespack/quantity"
import { STORE_COUNTRY } from "@lib/yespack/region-constants"
import { breadcrumbJsonLd, productJsonLd } from "@lib/yespack/seo/json-ld"
import JsonLd from "@lib/yespack/seo/json-ld-script"
import { getProductSpecs, type VariantSpecView } from "@lib/yespack/specs"
import { quantityInCart, variantAvailable } from "@lib/yespack/stock"
import { getVariantStock } from "@lib/yespack/variant-stock"
import { STORE_NAME } from "@lib/yespack/store-constants"
import { getVariantTiers } from "@lib/yespack/wholesale"
import { basePrice } from "@modules/yespack/catalog/product-card-data"
import BuyBox from "@modules/yespack/product/buy-box"
import type { BuyVariant } from "@modules/yespack/product/buy-state"
import Gallery, { type GalleryImage } from "@modules/yespack/product/gallery"
import type { WholesaleTier } from "@facilecommerce/ui/lib/wholesale"
import { HttpTypes } from "@medusajs/types"

type Props = { params: Promise<{ slug: string }> }

// Os campos de `listProducts` mais as categorias, para o caminho de migalhas.
const PRODUCT_FIELDS =
  "*variants.calculated_price,+variants.inventory_quantity,*variants.images,*variants.options,+metadata,+tags,*categories"

const findProduct = cache(
  async (handle: string): Promise<HttpTypes.StoreProduct | null> => {
    const {
      response: { products },
    } = await listProducts({
      countryCode: STORE_COUNTRY,
      queryParams: { handle, limit: 1, fields: PRODUCT_FIELDS },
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

  // Sem foto do produto, a imagem da loja (`app/opengraph-image.png`): o
  // `openGraph` daqui substitui o herdado, imagem incluída.
  const image = galleryImages(product)[0]?.url ?? "/opengraph-image.png"
  const description =
    product.subtitle ||
    product.description ||
    `${product.title}: embalagem Yespack para docinhos, ovos de colher e presentes.`
  const path = `/produto/${product.handle}`

  return {
    title: product.title,
    description,
    alternates: { canonical: path },
    openGraph: {
      title: product.title,
      description,
      url: path,
      siteName: STORE_NAME,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: product.title,
      description,
      images: [image],
    },
  }
}

const origin = () => getBaseURL().replace(/\/$/, "")

/**
 * Dados estruturados com os mesmos números da página: o preço base das
 * variantes que estão à venda e o estoque que decide o "Esgotado" (sem
 * descontar o carrinho de quem visita).
 */
const productStructuredData = (
  product: HttpTypes.StoreProduct,
  variants: BuyVariant[]
) => {
  const url = `${origin()}/produto/${product.handle}`
  const category = product.categories?.find((item) => item.handle)
  // SKU só quando há uma variante à venda: o produto não tem SKU próprio.
  const sku =
    variants.length === 1
      ? product.variants?.find((variant) => variant.id === variants[0].id)?.sku
      : null

  return [
    productJsonLd({
      name: product.title,
      description: product.description || product.subtitle,
      images: galleryImages(product).map((image) => image.url),
      url,
      sku,
      brand: STORE_NAME,
      prices: variants.map((variant) => variant.price),
      currency: "BRL",
      inStock: variants.some(
        (variant) =>
          !isSoldOut(
            variant.available,
            variant.spec?.minQuantity ?? 1,
            variant.spec?.stepQuantity ?? 1
          )
      ),
    }),
    breadcrumbJsonLd([
      { name: "Início", url: `${origin()}/` },
      ...(category
        ? [
            {
              name: category.name,
              url: `${origin()}/categoria/${category.handle}`,
            },
          ]
        : []),
      { name: product.title, url },
    ]),
  ]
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
    <>
      {productStructuredData(product, variants).map((data, index) => (
        <JsonLd key={index} data={data} />
      ))}
      <div className="content-container grid gap-8 py-6 lg:grid-cols-2 lg:gap-12 lg:py-10">
        <Gallery images={galleryImages(product)} />
        <BuyBox title={product.title} variants={variants} />
      </div>
    </>
  )
}
