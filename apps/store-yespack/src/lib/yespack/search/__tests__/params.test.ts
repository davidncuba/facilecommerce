import { describe, expect, it } from "vitest"

import {
  activeFilterCount,
  catalogHref,
  parseCatalogParams,
  type CatalogFilters,
} from "../params"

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

describe("parseCatalogParams", () => {
  it("sem parâmetros é o catálogo inteiro, por novidades", () => {
    expect(parseCatalogParams({})).toEqual(EMPTY)
  })

  it("apara o q e trata só espaços como sem busca", () => {
    expect(parseCatalogParams({ q: "  caixa kraft " }).q).toBe("caixa kraft")
    expect(parseCatalogParams({ q: "  " }).q).toBeNull()
    expect(parseCatalogParams({ q: ["a", "b"] }).q).toBe("a")
  })

  it("corta o q em 100 caracteres, como o campo do cabeçalho", () => {
    const long = `  ${"a".repeat(150)}  `

    expect(parseCatalogParams({ q: long }).q).toBe("a".repeat(100))
    expect(parseCatalogParams({ q: "b".repeat(100) }).q).toBe("b".repeat(100))
  })

  it("aceita um valor ou vários, sem repetição", () => {
    expect(parseCatalogParams({ material: "kraft" }).material).toEqual([
      "kraft",
    ])
    expect(
      parseCatalogParams({ cor: ["branca", "preta", "branca"] }).cor
    ).toEqual(["branca", "preta"])
  })

  it("fica com no máximo 20 valores por lista", () => {
    const fifty = Array.from({ length: 50 }, (_, i) => `cor-${i}`)

    const { cor } = parseCatalogParams({ cor: fifty })

    expect(cor).toHaveLength(20)
    expect(cor).toEqual(fifty.slice(0, 20))
  })

  it("aceita slug de Atributo com colchetes e acento já tirado", () => {
    expect(parseCatalogParams({ cor: "branca-[ficticio]" }).cor).toEqual([
      "branca-[ficticio]",
    ])
  })

  it("descarta valor vazio, longo, com barra, espaço ou controle", () => {
    const { material, visor, categoria } = parseCatalogParams({
      material: ["", "a".repeat(65), "a/b", "a b", "a\u0000b", "kraft"],
      visor: "a".repeat(64),
      categoria: ["caixas", "\tcaixas"],
    })

    expect(material).toEqual(["kraft"])
    expect(visor).toEqual(["a".repeat(64)])
    expect(categoria).toEqual(["caixas"])
  })

  it("só aceita medida no formato LxWxH", () => {
    expect(
      parseCatalogParams({
        medida: ["abc", "8x8x3", "15.5x12x4", "8x8", "8X8X3", "8x8x3x1", "1.x2x3"],
      }).medida
    ).toEqual(["8x8x3", "15.5x12x4"])
  })

  it("ordem inválida cai em relevância com q e em novidades sem q", () => {
    expect(parseCatalogParams({ ordem: "xyz" }).ordem).toBe("novidades")
    expect(parseCatalogParams({ q: "caixa", ordem: "xyz" }).ordem).toBe(
      "relevancia"
    )
    expect(parseCatalogParams({ q: "caixa" }).ordem).toBe("relevancia")
    expect(parseCatalogParams({ ordem: "menor-preco" }).ordem).toBe(
      "menor-preco"
    )
  })

  it("lê a página como o parsePage", () => {
    expect(parseCatalogParams({ page: "-1" }).page).toBe(1)
    expect(parseCatalogParams({ page: "abc" }).page).toBe(1)
    expect(parseCatalogParams({ page: "3" }).page).toBe(3)
  })
})

describe("catalogHref", () => {
  it("sem nada escolhido é só o caminho", () => {
    expect(catalogHref("/produtos", EMPTY, {})).toBe("/produtos")
  })

  it("põe os parâmetros na ordem fixa e repete os de vários valores", () => {
    const filters: CatalogFilters = {
      q: "caixa kraft",
      categoria: ["presente"],
      medida: ["8x8x3"],
      material: ["kraft", "papel-cartao"],
      cor: ["branca"],
      visor: ["com-visor"],
      ordem: "menor-preco",
      page: 2,
    }

    expect(catalogHref("/produtos", filters, {})).toBe(
      "/produtos?q=caixa+kraft&categoria=presente&medida=8x8x3" +
        "&material=kraft&material=papel-cartao&cor=branca&visor=com-visor" +
        "&ordem=menor-preco&page=2"
    )
  })

  it("volta para a página 1 ao mudar um filtro", () => {
    const filters = { ...EMPTY, page: 3 }

    expect(catalogHref("/produtos", filters, { cor: ["branca"] })).toBe(
      "/produtos?cor=branca"
    )
    expect(catalogHref("/produtos", filters, { ordem: "maior-preco" })).toBe(
      "/produtos?ordem=maior-preco"
    )
  })

  it("muda só a página quando a mudança é a página", () => {
    const filters = { ...EMPTY, cor: ["branca"] }

    expect(catalogHref("/produtos", filters, { page: 2 })).toBe(
      "/produtos?cor=branca&page=2"
    )
    expect(catalogHref("/produtos", { ...filters, page: 2 }, { page: 1 })).toBe(
      "/produtos?cor=branca"
    )
  })

  it("não escreve a ordem padrão de cada caso", () => {
    expect(
      catalogHref("/produtos", { ...EMPTY, q: "caixa", ordem: "relevancia" }, {})
    ).toBe("/produtos?q=caixa")
    expect(
      catalogHref("/produtos", { ...EMPTY, q: "caixa", ordem: "novidades" }, {})
    ).toBe("/produtos?q=caixa&ordem=novidades")
  })

  it("com a busca nova, a ordem padrão acompanha o q", () => {
    expect(catalogHref("/produtos", EMPTY, { q: "caixa" })).toBe(
      "/produtos?q=caixa"
    )
    expect(
      catalogHref(
        "/produtos",
        { ...EMPTY, q: "caixa", ordem: "relevancia" },
        { q: null }
      )
    ).toBe("/produtos")
    expect(
      catalogHref("/produtos", { ...EMPTY, ordem: "menor-preco" }, { q: "caixa" })
    ).toBe("/produtos?q=caixa&ordem=menor-preco")
  })
})

describe("activeFilterCount", () => {
  it("soma os valores escolhidos dos grupos, sem q, ordem nem página", () => {
    expect(activeFilterCount(EMPTY)).toBe(0)
    expect(
      activeFilterCount({
        ...EMPTY,
        q: "caixa",
        ordem: "menor-preco",
        page: 4,
        categoria: ["a"],
        medida: ["8x8x3", "9x9x3"],
        material: ["kraft"],
        cor: ["branca"],
        visor: ["sem-visor"],
      })
    ).toBe(6)
  })
})
