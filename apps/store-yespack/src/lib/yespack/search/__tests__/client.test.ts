import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const fetch = vi.fn()

vi.mock("server-only", () => ({}))
vi.mock("@lib/config", () => ({
  sdk: { client: { fetch: (...args: unknown[]) => fetch(...args) } },
}))

import { getAttributeLabels, searchCatalog } from "../client"
import type { CatalogFilters } from "../params"
import type { CatalogLists } from "../query"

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

const LISTS: CatalogLists = {
  categories: {},
  labels: { material: { kraft: "Kraft" }, color: {}, window_type: {} },
}

const values = (...pairs: [string, number][]) => ({
  type: "value",
  values: pairs.map(([value, count]) => ({ value, count })),
})

describe("searchCatalog", () => {
  beforeEach(() => {
    fetch.mockReset()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("faz uma chamada só, com cache do catálogo", async () => {
    fetch.mockResolvedValue({
      results: [{ hits: [], facets: {}, metadata: { count: 0 } }],
    })

    await searchCatalog(EMPTY, LISTS)

    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledWith(
      "/store/search",
      expect.objectContaining({
        method: "POST",
        body: { queries: expect.any(Array) },
        next: expect.objectContaining({ revalidate: 300 }),
      })
    )
  })

  it("junta hits e total da principal com os facets de cada contagem", async () => {
    fetch.mockResolvedValue({
      results: [
        {
          hits: [{ id: "prod_1" }, { id: "prod_2" }],
          facets: {
            category_ids: values(["pcat_docinhos", 2]),
            size: values(["8x8x3", 1]),
            color: values(["branca", 2]),
            window_type: values(),
          },
          metadata: { skip: 0, take: 24, count: 30 },
        },
        {
          hits: [],
          facets: { material: values(["kraft", 2], ["papel", 5]) },
          metadata: { skip: 0, take: 0, count: 7 },
        },
      ],
    })

    const result = await searchCatalog({ ...EMPTY, material: ["kraft"] }, LISTS)

    expect(result).toEqual({
      ok: true,
      ids: ["prod_1", "prod_2"],
      total: 30,
      facets: {
        category_ids: [{ value: "pcat_docinhos", count: 2 }],
        size: [{ value: "8x8x3", count: 1 }],
        material: [
          { value: "kraft", count: 2 },
          { value: "papel", count: 5 },
        ],
        color: [{ value: "branca", count: 2 }],
        window_type: [],
      },
    })
  })

  it("com a chamada rejeitada devolve ok: false", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    fetch.mockRejectedValue(new Error("offline"))

    await expect(searchCatalog(EMPTY, LISTS)).resolves.toEqual({ ok: false })
    expect(error).toHaveBeenCalled()
  })

  it("sem a lista de categorias devolve ok: false sem chamar a busca", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})

    await expect(
      searchCatalog(EMPTY, { ...LISTS, categories: null })
    ).resolves.toEqual({ ok: false })
    expect(fetch).not.toHaveBeenCalled()
  })

  it("com resposta sem resultados devolve ok: false", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    fetch.mockResolvedValue({ results: [] })

    await expect(searchCatalog(EMPTY, LISTS)).resolves.toEqual({ ok: false })
  })
})

describe("getAttributeLabels", () => {
  beforeEach(() => {
    fetch.mockReset()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("agrupa os rótulos por tipo e slug", async () => {
    fetch.mockResolvedValue({
      attribute_values: [
        { kind: "material", slug: "kraft", label: "Kraft" },
        { kind: "color", slug: "branca-[ficticio]", label: "Branca [FICTÍCIO]" },
        { kind: "window_type", slug: "com-visor", label: "Com visor" },
      ],
    })

    await expect(getAttributeLabels()).resolves.toEqual({
      material: { kraft: "Kraft" },
      color: { "branca-[ficticio]": "Branca [FICTÍCIO]" },
      window_type: { "com-visor": "Com visor" },
    })
    expect(fetch).toHaveBeenCalledWith(
      "/store/attribute-values",
      expect.objectContaining({
        next: expect.objectContaining({ revalidate: 300 }),
      })
    )
  })

  it("sem a API devolve null", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    fetch.mockRejectedValue(new Error("offline"))

    await expect(getAttributeLabels()).resolves.toBeNull()
    expect(error).toHaveBeenCalled()
  })

  it("com a leitura falha, ?material=kraft é busca indisponível, não o catálogo inteiro", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    fetch.mockRejectedValueOnce(new Error("offline"))

    const labels = await getAttributeLabels()
    const result = await searchCatalog(
      { ...EMPTY, material: ["kraft"] },
      { categories: {}, labels }
    )

    expect(result).toEqual({ ok: false })
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
