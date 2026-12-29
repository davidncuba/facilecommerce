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
  categories: {
    presente: { id: "pcat_presente", name: "Caixas para presente" },
    docinhos: { id: "pcat_docinhos", name: "Docinhos" },
    // Mesmo nome sob outro pai: só o id separa as duas.
    "kraft-presente": { id: "pcat_kraft_1", name: "Kraft" },
    "kraft-docinhos": { id: "pcat_kraft_2", name: "Kraft" },
  },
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
          facets: [
            "category_ids",
            "size",
            "material",
            "color",
            "window_type",
          ].map(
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
      ["category_ids", "size", "window_type"].map(facet)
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

  it("filtra categoria pelo id e medida pela chave", () => {
    const [main] = buildSearchQueries(
      { ...EMPTY, categoria: ["presente", "docinhos"], medida: ["8x8x3"] },
      LISTS
    )

    expect(main.filters).toEqual({
      category_ids: { $in: ["pcat_presente", "pcat_docinhos"] },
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
      { ...LISTS, categoryId: "pcat_presente" }
    )

    const fixed = { category_ids: { $in: ["pcat_presente"] } }
    expect(queries[0].filters).toEqual({
      $and: [fixed],
      category_ids: { $in: ["pcat_docinhos"] },
    })
    expect(queries[1].filters).toEqual({ $and: [fixed] })
  })
})

describe("facetOptions", () => {
  const facets: SearchFacets = {
    category_ids: [
      { value: "pcat_docinhos", count: 2 },
      { value: "pcat_presente", count: 5 },
      { value: "pcat_fora_da_lista", count: 1 },
      { value: "pcat_kraft_1", count: 3 },
      { value: "pcat_kraft_2", count: 4 },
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

  it("troca o id da categoria pelo slug e pelo nome da loja", () => {
    const options = facetOptions(facets, { ...EMPTY, categoria: ["docinhos"] }, LISTS)

    expect(options.category_ids).toEqual([
      {
        value: "presente",
        label: "Caixas para presente",
        count: 5,
        selected: false,
      },
      { value: "docinhos", label: "Docinhos", count: 2, selected: true },
      { value: "kraft-presente", label: "Kraft", count: 3, selected: false },
      { value: "kraft-docinhos", label: "Kraft", count: 4, selected: false },
    ])
  })

  it("separa categorias de mesmo nome pelo id", () => {
    const [main] = buildSearchQueries(
      { ...EMPTY, categoria: ["kraft-docinhos"] },
      LISTS
    )
    expect(main.filters).toEqual({ category_ids: { $in: ["pcat_kraft_2"] } })

    const options = facetOptions(
      { ...facets, category_ids: [] },
      { ...EMPTY, categoria: ["kraft-docinhos"] },
      LISTS
    )
    expect(options.category_ids).toEqual([
      { value: "kraft-docinhos", label: "Kraft", count: 0, selected: true },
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
