import { describe, expect, it } from "vitest"

import type { CatalogFilters } from "../params"
import {
  buildSearchQueries,
  facetOptions,
  type CatalogLists,
  type SearchFacets,
} from "../query"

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
  categories: { presente: "Caixas para presente", docinhos: "Docinhos" },
  labels: {
    material: { kraft: "Kraft", "papel-cartao": "Papel cartão" },
    color: { branco: "Branco", "branca-[ficticio]": "Branca [FICTÍCIO]" },
    window_type: { "com-visor": "Com visor", "sem-visor": "Sem visor" },
  },
}

const facet = (field: string) => ({ field, limit: 100 })

describe("buildSearchQueries", () => {
  it("sem escolha é uma consulta só, com todos os facets", () => {
    const queries = buildSearchQueries(EMPTY, LISTS)

    expect(queries).toEqual([
      {
        entity: "product",
        fields: ["id"],
        filters: {},
        pagination: { skip: 0, take: 24, order: { created_at: "DESC" } },
        search_options: {
          facets: ["category", "size", "material", "color", "window_type"].map(
            facet
          ),
        },
      },
    ])
  })

  it("conta cada grupo escolhido sem o próprio filtro", () => {
    const queries = buildSearchQueries(
      { ...EMPTY, material: ["kraft"], cor: ["branco"] },
      LISTS
    )

    expect(queries).toHaveLength(3)
    const [main, material, color] = queries
    expect(main.filters).toEqual({
      material: { $in: ["kraft"] },
      color: { $in: ["branco"] },
    })
    expect(main.search_options?.facets).toEqual(
      ["category", "size", "window_type"].map(facet)
    )
    expect(material).toEqual({
      entity: "product",
      fields: ["id"],
      filters: { color: { $in: ["branco"] } },
      pagination: { take: 0 },
      search_options: { facets: [facet("material")] },
    })
    expect(color.filters).toEqual({ material: { $in: ["kraft"] } })
    expect(color.search_options?.facets).toEqual([facet("color")])
  })

  it("pagina pelo PAGE_SIZE", () => {
    const [main] = buildSearchQueries({ ...EMPTY, page: 3 }, LISTS)

    expect(main.pagination).toMatchObject({ skip: 48, take: 24 })
  })

  it("ordena pelos campos de preço e data, e por relevância sem ordem", () => {
    const order = (ordem: CatalogFilters["ordem"]) =>
      buildSearchQueries({ ...EMPTY, ordem }, LISTS)[0].pagination?.order

    expect(order("menor-preco")).toEqual({ min_price_brl: "ASC" })
    expect(order("maior-preco")).toEqual({ max_price_brl: "DESC" })
    expect(order("novidades")).toEqual({ created_at: "DESC" })
    expect(order("relevancia")).toBeUndefined()
  })

  it("busca com q e tolerância a erro em todas as consultas", () => {
    const queries = buildSearchQueries(
      { ...EMPTY, q: "caxa", ordem: "relevancia", visor: ["com-visor"] },
      LISTS
    )

    for (const query of queries) {
      expect(query.filters?.q).toBe("caxa")
      expect(query.search_options?.typo_tolerance).toBe(true)
    }
  })

  it("sem q não manda q nem tolerância", () => {
    const [main] = buildSearchQueries(EMPTY, LISTS)

    expect(main.filters).not.toHaveProperty("q")
    expect(main.search_options).not.toHaveProperty("typo_tolerance")
  })

  it("filtra categoria pelo nome e medida pela chave", () => {
    const [main] = buildSearchQueries(
      { ...EMPTY, categoria: ["presente", "docinhos"], medida: ["8x8x3"] },
      LISTS
    )

    expect(main.filters).toEqual({
      category: { $in: ["Caixas para presente", "Docinhos"] },
      size: { $in: ["8x8x3"] },
    })
  })

  it("descarta valores fora das listas reais", () => {
    const queries = buildSearchQueries(
      {
        ...EMPTY,
        categoria: ["nao-existe"],
        material: ["inventado", "kraft"],
        cor: ["roxa"],
      },
      LISTS
    )

    expect(queries).toHaveLength(2)
    expect(queries[0].filters).toEqual({ material: { $in: ["kraft"] } })
  })

  it("aceita slug de Atributo com colchetes", () => {
    const [main] = buildSearchQueries(
      { ...EMPTY, cor: ["branca-[ficticio]"] },
      LISTS
    )

    expect(main.filters).toEqual({ color: { $in: ["branca-[ficticio]"] } })
  })

  it("fixa a categoria da página em todas as consultas", () => {
    const queries = buildSearchQueries(
      { ...EMPTY, categoria: ["docinhos"] },
      { ...LISTS, categoryName: "Caixas para presente" }
    )

    const fixed = { category: { $in: ["Caixas para presente"] } }
    expect(queries[0].filters).toEqual({
      $and: [fixed],
      category: { $in: ["Docinhos"] },
    })
    expect(queries[1].filters).toEqual({ $and: [fixed] })
  })
})

describe("facetOptions", () => {
  const facets: SearchFacets = {
    category: [
      { value: "Docinhos", count: 2 },
      { value: "Caixas para presente", count: 5 },
      { value: "Categoria fora da lista", count: 1 },
    ],
    size: [
      { value: "15.5x12x4", count: 1 },
      { value: "8x8x3", count: 3 },
      { value: "20x20x10", count: 0 },
    ],
    material: [
      { value: "papel-cartao", count: 0 },
      { value: "kraft", count: 4 },
      { value: "sem-rotulo", count: 1 },
    ],
    color: [],
    window_type: [{ value: "sem-visor", count: 2 }],
  }

  it("dá rótulo, contagem e escolha; esconde zero não escolhido", () => {
    const options = facetOptions(
      facets,
      { ...EMPTY, material: ["papel-cartao"], cor: ["branco"] },
      LISTS
    )

    expect(options.material).toEqual([
      { value: "kraft", label: "Kraft", count: 4, selected: false },
      { value: "papel-cartao", label: "Papel cartão", count: 0, selected: true },
    ])
    expect(options.color).toEqual([
      { value: "branco", label: "Branco", count: 0, selected: true },
    ])
    expect(options.window_type).toEqual([
      { value: "sem-visor", label: "Sem visor", count: 2, selected: false },
    ])
  })

  it("ordena medida pelo volume, com o rótulo do card", () => {
    const options = facetOptions(facets, { ...EMPTY, medida: ["20x20x10"] }, LISTS)

    expect(options.size).toEqual([
      { value: "8x8x3", label: "8×8×3 cm", count: 3, selected: false },
      { value: "15.5x12x4", label: "15,5×12×4 cm", count: 1, selected: false },
      { value: "20x20x10", label: "20×20×10 cm", count: 0, selected: true },
    ])
  })

  it("troca o nome da categoria pelo slug da loja", () => {
    const options = facetOptions(facets, { ...EMPTY, categoria: ["docinhos"] }, LISTS)

    expect(options.category).toEqual([
      {
        value: "presente",
        label: "Caixas para presente",
        count: 5,
        selected: false,
      },
      { value: "docinhos", label: "Docinhos", count: 2, selected: true },
    ])
  })

  it("não mostra valor que não está nas listas, escolhido ou do índice", () => {
    const options = facetOptions(facets, { ...EMPTY, cor: ["roxa"] }, LISTS)

    expect(options.color).toEqual([])
    expect(options.material.map((option) => option.value)).not.toContain(
      "sem-rotulo"
    )
  })
})
