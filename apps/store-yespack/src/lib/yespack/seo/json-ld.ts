import { STORE_NAME } from "@lib/yespack/store-constants"

// Dados estruturados (schema.org) da loja. Nunca `aggregateRating` nem
// `review`: a loja não tem avaliações, e o preço e o estoque têm de ser os da
// página.

const CONTEXT = "https://schema.org"

export type ProductJsonLdInput = {
  name: string
  description?: string | null
  images: string[]
  url: string
  sku?: string | null
  brand: string
  /** Preços unitários das variantes (quantidade 1, sem atacado). */
  prices: number[]
  currency: "BRL"
  inStock: boolean
}

export function productJsonLd(input: ProductJsonLdInput): object {
  return {
    "@context": CONTEXT,
    "@type": "Product",
    name: input.name,
    ...(input.description ? { description: input.description } : {}),
    ...(input.images.length ? { image: input.images } : {}),
    ...(input.sku ? { sku: input.sku } : {}),
    brand: { "@type": "Brand", name: input.brand },
    url: input.url,
    offers: {
      "@type": "AggregateOffer",
      lowPrice: Math.min(...input.prices),
      highPrice: Math.max(...input.prices),
      offerCount: input.prices.length,
      priceCurrency: input.currency,
      availability: input.inStock
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock",
      url: input.url,
    },
  }
}

export function breadcrumbJsonLd(
  items: { name: string; url: string }[]
): object {
  return {
    "@context": CONTEXT,
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  }
}

export function organizationJsonLd(input: {
  name: string
  origin: string
}): object {
  return {
    "@context": CONTEXT,
    "@type": "Organization",
    name: input.name,
    url: input.origin,
    logo: `${input.origin}/icon.svg`,
  }
}

export function websiteJsonLd(origin: string): object {
  return {
    "@context": CONTEXT,
    "@type": "WebSite",
    name: STORE_NAME,
    url: origin,
    potentialAction: {
      "@type": "SearchAction",
      target: `${origin}/produtos?q={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  }
}
