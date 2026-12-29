// @vitest-environment node
import { readFileSync } from "node:fs"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { STORE_NAME } from "@lib/yespack/store-constants"

import {
  breadcrumbJsonLd,
  organizationJsonLd,
  productJsonLd,
  websiteJsonLd,
} from "../json-ld"
import JsonLd from "../json-ld-script"

const product = (
  overrides: Partial<Parameters<typeof productJsonLd>[0]> = {}
) =>
  productJsonLd({
    name: "Caixa para 4 doces",
    description: "Caixa kraft com visor.",
    images: ["https://cdn.example.com/caixa.jpg"],
    url: "https://loja.example.com/produto/caixa-4-doces",
    sku: "CX-4",
    brand: "Yespack Brasil",
    prices: [12.9, 9.5],
    currency: "BRL",
    inStock: true,
    ...overrides,
  })

describe("productJsonLd", () => {
  it("resume os preços unitários num AggregateOffer", () => {
    const data = product() as Record<string, unknown>

    expect(data["@context"]).toBe("https://schema.org")
    expect(data["@type"]).toBe("Product")
    expect(data.name).toBe("Caixa para 4 doces")
    expect(data.image).toEqual(["https://cdn.example.com/caixa.jpg"])
    expect(data.sku).toBe("CX-4")
    expect(data.brand).toEqual({ "@type": "Brand", name: "Yespack Brasil" })
    expect(data.offers).toEqual({
      "@type": "AggregateOffer",
      lowPrice: 9.5,
      highPrice: 12.9,
      offerCount: 2,
      priceCurrency: "BRL",
      availability: "https://schema.org/InStock",
      url: "https://loja.example.com/produto/caixa-4-doces",
    })
  })

  it("nunca leva aggregateRating nem review", () => {
    const json = JSON.stringify(product())

    expect(json).not.toMatch(/aggregateRating/i)
    expect(json).not.toMatch(/review/i)
  })

  it("sem estoque é OutOfStock", () => {
    const data = product({ inStock: false }) as {
      offers: { availability: string }
    }

    expect(data.offers.availability).toBe("https://schema.org/OutOfStock")
  })

  it("deixa de fora descrição, SKU e imagens vazios", () => {
    const data = product({ description: null, sku: null, images: [] })

    expect(data).not.toHaveProperty("description")
    expect(data).not.toHaveProperty("sku")
    expect(data).not.toHaveProperty("image")
  })
})

describe("breadcrumbJsonLd", () => {
  it("numera os itens a partir de 1", () => {
    expect(
      breadcrumbJsonLd([
        { name: "Início", url: "https://loja.example.com/" },
        { name: "Caixas", url: "https://loja.example.com/categoria/caixas" },
      ])
    ).toEqual({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: "Início",
          item: "https://loja.example.com/",
        },
        {
          "@type": "ListItem",
          position: 2,
          name: "Caixas",
          item: "https://loja.example.com/categoria/caixas",
        },
      ],
    })
  })
})

describe("organizationJsonLd e websiteJsonLd", () => {
  it("Organization com nome, logo e URL", () => {
    expect(
      organizationJsonLd({
        name: "Yespack Brasil",
        origin: "https://loja.example.com",
      })
    ).toEqual({
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "Yespack Brasil",
      url: "https://loja.example.com",
      logo: "https://loja.example.com/icon.svg",
    })
  })

  it("WebSite com a busca de /produtos", () => {
    expect(websiteJsonLd("https://loja.example.com")).toEqual({
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: STORE_NAME,
      url: "https://loja.example.com",
      potentialAction: {
        "@type": "SearchAction",
        target: "https://loja.example.com/produtos?q={search_term_string}",
        "query-input": "required name=search_term_string",
      },
    })
  })
})

describe("<JsonLd>", () => {
  it("escapa </script> dentro dos dados", () => {
    const html = renderToStaticMarkup(
      createElement(JsonLd, { data: { name: "</script><script>alert(1)" } })
    )

    expect(html).toMatch(/^<script type="application\/ld\+json">/)
    expect(html.match(/<\/script>/g)).toHaveLength(1)
    expect(html).toContain("\\u003c/script>\\u003cscript>alert(1)")
  })
})

describe("STORE_NAME", () => {
  it("é o storeName do perfil da loja", () => {
    const profile = JSON.parse(
      readFileSync(
        new URL(
          "../../../../../../../stores/yespack/profile.json",
          import.meta.url
        ),
        "utf8"
      )
    )

    expect(STORE_NAME).toBe(profile.storeName)
  })
})
