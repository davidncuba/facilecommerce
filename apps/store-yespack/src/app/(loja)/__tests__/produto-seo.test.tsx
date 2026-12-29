// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

const listProducts = vi.fn()
const getVariantStock = vi.fn()
const getProductSpecs = vi.fn()

vi.mock("server-only", () => ({}))
vi.mock("@lib/data/products", () => ({
  listProducts: (args: unknown) => listProducts(args),
}))
vi.mock("@lib/data/cart", () => ({ retrieveCart: async () => null }))
vi.mock("@lib/yespack/variant-stock", () => ({
  getVariantStock: (id: string) => getVariantStock(id),
}))
vi.mock("@lib/yespack/specs", () => ({
  getProductSpecs: (id: string) => getProductSpecs(id),
}))
vi.mock("@lib/yespack/wholesale", () => ({
  getVariantTiers: async () => new Map(),
}))
vi.mock("@modules/yespack/product/buy-box", () => ({ default: () => null }))
vi.mock("@modules/yespack/product/gallery", () => ({ default: () => null }))

import ProdutoPage, { generateMetadata } from "../produto/[slug]/page"

const variant = (id: string, amount: number, sku: string) => ({
  id,
  sku,
  title: id,
  calculated_price: { calculated_amount: amount },
  inventory_quantity: 50,
  manage_inventory: true,
  allow_backorder: false,
})

const PRODUCT = {
  id: "prod_1",
  handle: "caixa",
  title: "Caixa",
  description: "Caixa kraft.",
  thumbnail: "https://cdn.example.com/capa.jpg",
  images: [
    { id: "img_1", url: "https://cdn.example.com/frente.jpg" },
    { id: "img_2", url: "https://cdn.example.com/lado.jpg" },
  ],
  categories: [{ id: "pcat_1", name: "Docinhos", handle: "docinhos" }],
  variants: [variant("v1", 12.9, "CX-1"), variant("v2", 9.5, "CX-2")],
}

const props = { params: Promise.resolve({ slug: "caixa" }) }

const jsonLd = async () => {
  const html = renderToStaticMarkup(await ProdutoPage(props))

  return [
    ...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g),
  ].map((match) => JSON.parse(match[1]))
}

describe("SEO da página do produto", () => {
  beforeEach(() => {
    listProducts.mockReset()
    getVariantStock.mockReset()
    getProductSpecs.mockReset()
    listProducts.mockResolvedValue({
      response: { products: [PRODUCT], count: 1 },
    })
    getVariantStock.mockResolvedValue(
      new Map([
        ["v1", 50],
        ["v2", 50],
      ])
    )
    getProductSpecs.mockResolvedValue(new Map())
  })

  it("Open Graph e Twitter com a primeira foto do produto", async () => {
    const metadata = await generateMetadata(props)

    expect(metadata.alternates?.canonical).toBe("/produto/caixa")
    expect(metadata.openGraph?.images).toEqual([
      "https://cdn.example.com/frente.jpg",
    ])
    expect(metadata.twitter?.images).toEqual([
      "https://cdn.example.com/frente.jpg",
    ])
  })

  it("sem foto, a imagem da loja", async () => {
    listProducts.mockResolvedValue({
      response: {
        products: [{ ...PRODUCT, images: [], thumbnail: null }],
        count: 1,
      },
    })

    expect((await generateMetadata(props)).openGraph?.images).toEqual([
      "/opengraph-image.png",
    ])
  })

  it("JSON-LD com os preços base das variantes e o caminho da categoria", async () => {
    const [product, breadcrumb] = await jsonLd()

    expect(product["@type"]).toBe("Product")
    expect(product.offers).toMatchObject({
      lowPrice: 9.5,
      highPrice: 12.9,
      offerCount: 2,
      availability: "https://schema.org/InStock",
    })
    expect(product).not.toHaveProperty("sku")
    expect(
      breadcrumb.itemListElement.map((item: { name: string }) => item.name)
    ).toEqual(["Início", "Docinhos", "Caixa"])
  })

  it("esgotado pelo estoque fresco e pelo mínimo é OutOfStock", async () => {
    getVariantStock.mockResolvedValue(
      new Map([
        ["v1", 0],
        ["v2", 10],
      ])
    )
    // v2 tem 10 caixas, mas o mínimo é 12: a página mostra Esgotado
    getProductSpecs.mockResolvedValue(
      new Map([["v2", { minQuantity: 12, stepQuantity: 1 }]])
    )

    const [product] = await jsonLd()

    expect(product.offers.availability).toBe("https://schema.org/OutOfStock")
  })
})
