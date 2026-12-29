import { beforeEach, describe, expect, it, vi } from "vitest"

const productList = vi.fn()
const categoryList = vi.fn()

vi.mock("server-only", () => ({}))
vi.mock("@lib/util/site", () => ({
  getSiteOrigin: async () => "https://loja.example.com",
}))
vi.mock("@lib/config", () => ({
  sdk: {
    store: {
      product: { list: (query: unknown) => productList(query) },
      category: { list: (query: unknown) => categoryList(query) },
    },
  },
}))

import robots from "../robots"
import sitemap from "../sitemap"

describe("sitemap", () => {
  beforeEach(() => {
    productList.mockReset()
    categoryList.mockReset()
  })

  it("lista só produtos publicados e categorias ativas", async () => {
    productList.mockResolvedValue({
      products: [
        { handle: "caixa-publicada", status: "published" },
        { handle: "caixa-rascunho", status: "draft" },
      ],
      count: 2,
    })
    categoryList.mockResolvedValue({
      product_categories: [
        { handle: "caixas", is_active: true, is_internal: false },
        { handle: "inativa", is_active: false },
        { handle: "interna", is_internal: true },
        // a API da loja não devolve is_active: sem o campo, vale o filtro dela
        { handle: "sacolas" },
      ],
      count: 4,
    })

    const urls = (await sitemap()).map((entry) => entry.url)

    expect(urls).toContain("https://loja.example.com/produto/caixa-publicada")
    expect(urls).not.toContain(
      "https://loja.example.com/produto/caixa-rascunho"
    )
    expect(urls).toContain("https://loja.example.com/categoria/caixas")
    expect(urls).toContain("https://loja.example.com/categoria/sacolas")
    expect(urls).not.toContain("https://loja.example.com/categoria/inativa")
    expect(urls).not.toContain("https://loja.example.com/categoria/interna")
    expect(productList).toHaveBeenCalledWith(
      expect.objectContaining({ fields: expect.stringContaining("status") })
    )
  })
})

describe("robots", () => {
  const disallow = async () => {
    const rules = (await robots()).rules

    return Array.isArray(rules) ? rules[0].disallow : rules.disallow
  }

  it("bloqueia as páginas de busca", async () => {
    expect(await disallow()).toContain("/produtos?*q=")
  })

  it("bloqueia o checkout e o pedido, sem as rotas do starter", async () => {
    const paths = await disallow()

    expect(paths).toContain("/checkout")
    expect(paths).toContain("/pedido/")
    expect(paths).not.toContain("/*/checkout")
    expect(paths).not.toContain("/*/account")
    expect(paths).not.toContain("/*/order/")
  })
})
