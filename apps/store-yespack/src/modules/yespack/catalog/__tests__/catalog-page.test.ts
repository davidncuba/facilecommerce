import { beforeEach, describe, expect, it, vi } from "vitest"

import type { CatalogFilters } from "@lib/yespack/search/params"

const listProducts = vi.fn()
const listCategories = vi.fn()
const searchCatalog = vi.fn()
const getAttributeLabels = vi.fn()

vi.mock("server-only", () => ({}))
vi.mock("@lib/data/products", () => ({
  listProducts: (...args: unknown[]) => listProducts(...args),
}))
vi.mock("@lib/data/categories", () => ({
  listCategories: (...args: unknown[]) => listCategories(...args),
}))
vi.mock("@lib/yespack/search/client", () => ({
  searchCatalog: (...args: unknown[]) => searchCatalog(...args),
  getAttributeLabels: () => getAttributeLabels(),
}))
vi.mock("../load-card-data", () => ({
  CARD_PRODUCT_FIELDS: "id,handle",
  loadCardData: async (products: { id: string }[]) =>
    products.map((product) => ({ href: `/produto/${product.id}` })),
}))

const { loadFilteredCatalog } = await import("../catalog-page")

const EMPTY: CatalogFilters = {
  q: null,
  categoria: [],
  medida: [],
  material: [],
  cor: [],
  visor: [],
  ordem: "novidades",
  page: 1,
}

const LABELS = {
  material: { kraft: "Kraft", duplex: "Duplex" },
  color: { branca: "Branca" },
  window_type: { "com-visor": "Com visor" },
}

const products = (...ids: string[]) => ({
  response: { products: ids.map((id) => ({ id })), count: ids.length },
})

describe("loadFilteredCatalog", () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    listProducts.mockReset()
    searchCatalog.mockReset()
    listCategories
      .mockReset()
      .mockResolvedValue([{ handle: "caixas", name: "Caixas" }])
    getAttributeLabels.mockReset().mockResolvedValue(LABELS)
  })

  it("monta os cards na ordem do índice, com o total e os grupos", async () => {
    searchCatalog.mockResolvedValue({
      ok: true,
      ids: ["b", "a"],
      total: 30,
      facets: {
        category: [{ value: "Caixas", count: 2 }],
        size: [],
        material: [{ value: "kraft", count: 7 }],
        color: [],
        window_type: [],
      },
    })
    listProducts.mockResolvedValue(products("a", "b"))

    const result = await loadFilteredCatalog(
      { ...EMPTY, material: ["kraft"] },
      {}
    )

    expect(listProducts).toHaveBeenCalledWith(
      expect.objectContaining({
        queryParams: expect.objectContaining({
          id: ["b", "a"],
          fields: "id,handle",
        }),
      })
    )
    expect(result).toMatchObject({
      kind: "search",
      total: 30,
      catalog: {
        items: [{ href: "/produto/b" }, { href: "/produto/a" }],
        page: 1,
        totalPages: 2,
      },
    })
    if (result.kind !== "search") throw new Error("esperava a busca")
    expect(result.facets.material).toEqual([
      { value: "kraft", label: "Kraft", count: 7, selected: true },
    ])
    expect(result.facets.category).toEqual([
      { value: "caixas", label: "Caixas", count: 2, selected: false },
    ])
  })

  it("descarta valores da URL que não estão nas listas reais", async () => {
    searchCatalog.mockResolvedValue({ ok: true, ids: [], total: 0, facets: {} })

    const result = await loadFilteredCatalog(
      {
        ...EMPTY,
        categoria: ["caixas", "sumiu"],
        cor: ["roxa"],
        material: ["kraft"],
        visor: ["nao-existe"],
        ordem: "relevancia",
      },
      {}
    )

    const expected = {
      ...EMPTY,
      categoria: ["caixas"],
      material: ["kraft"],
      ordem: "novidades",
    }
    expect(searchCatalog).toHaveBeenCalledWith(expected, {
      categories: { caixas: "Caixas" },
      labels: LABELS,
    })
    expect(result).toMatchObject({ kind: "search", filters: expected })
    expect(listProducts).not.toHaveBeenCalled()
  })

  it("na categoria, ignora o filtro de categoria e fixa a da página", async () => {
    searchCatalog.mockResolvedValue({ ok: true, ids: [], total: 0, facets: {} })

    await loadFilteredCatalog(
      { ...EMPTY, categoria: ["caixas"] },
      { categoryName: "Caixas", categoryId: "pcat_1" }
    )

    expect(searchCatalog).toHaveBeenCalledWith(
      EMPTY,
      expect.objectContaining({ categoryName: "Caixas" })
    )
  })

  it("página absurda não vira erro na busca e passa do total", async () => {
    searchCatalog.mockResolvedValue({ ok: true, ids: [], total: 3, facets: {} })

    const result = await loadFilteredCatalog(
      { ...EMPTY, page: 999999999999999 },
      {}
    )

    const [queried] = searchCatalog.mock.calls[0] as [CatalogFilters]
    expect(queried.page).toBeLessThanOrEqual(10_000)
    expect(result.kind).toBe("search")
    expect(result.catalog.page).toBe(999999999999999)
    expect(result.catalog.totalPages).toBe(1)
  })

  it("sem as categorias, a busca recebe null e cai no catálogo da 2b", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    listCategories.mockRejectedValue(new Error("fora do ar"))
    searchCatalog.mockResolvedValue({ ok: false })
    listProducts.mockResolvedValue(products("a"))

    const result = await loadFilteredCatalog(
      { ...EMPTY, material: ["kraft"], page: 2 },
      { categoryName: "Caixas", categoryId: "pcat_1" }
    )

    expect(searchCatalog).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ categories: null })
    )
    expect(listProducts).toHaveBeenCalledWith(
      expect.objectContaining({
        pageParam: 2,
        queryParams: expect.objectContaining({ category_id: ["pcat_1"] }),
      })
    )
    expect(result).toEqual({
      kind: "fallback",
      catalog: { items: [{ href: "/produto/a" }], page: 2, totalPages: 1 },
    })
  })

  it("sem os rótulos, a busca recebe null", async () => {
    getAttributeLabels.mockResolvedValue(null)
    searchCatalog.mockResolvedValue({ ok: false })
    listProducts.mockResolvedValue(products())

    const result = await loadFilteredCatalog({ ...EMPTY, cor: ["roxa"] }, {})

    expect(searchCatalog).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ labels: null })
    )
    expect(result.kind).toBe("fallback")
  })
})
