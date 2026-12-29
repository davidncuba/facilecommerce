import { beforeEach, describe, expect, it, vi } from "vitest"

const getCategoryByHandle = vi.fn()

vi.mock("server-only", () => ({}))
vi.mock("@lib/data/categories", () => ({
  getCategoryByHandle: (handles: string[]) => getCategoryByHandle(handles),
}))
vi.mock("@modules/yespack/catalog/catalog-page", () => ({
  loadFilteredCatalog: vi.fn(),
}))
vi.mock("@modules/yespack/catalog/catalog-view", () => ({
  default: () => null,
}))

import { generateMetadata as categoriaMetadata } from "../categoria/[slug]/page"
import { generateMetadata as produtosMetadata } from "../produtos/page"

const produtos = (searchParams: Record<string, string | string[]>) =>
  produtosMetadata({ searchParams: Promise.resolve(searchParams) })

const categoria = (searchParams: Record<string, string | string[]>) =>
  categoriaMetadata({
    params: Promise.resolve({ slug: "caixas" }),
    searchParams: Promise.resolve(searchParams),
  })

describe("metadados de /produtos", () => {
  it("com filtro: noindex, follow e canonical sem parâmetros", async () => {
    const metadata = await produtos({ cor: "x" })

    expect(metadata.robots).toEqual({ index: false, follow: true })
    expect(metadata.alternates?.canonical).toBe("/produtos")
  })

  it.each([
    [{ q: "caixa" }],
    [{ ordem: "menor-preco" }],
    [{ medida: "8x8x3", page: "2" }],
  ])("com busca, ordem ou filtro (%j): noindex", async (params) => {
    const metadata = await produtos(params)

    expect(metadata.robots).toEqual({ index: false, follow: true })
    expect(metadata.alternates?.canonical).toBe("/produtos")
  })

  it("?page=2 sozinho é indexável e tem o próprio canonical", async () => {
    const metadata = await produtos({ page: "2" })

    expect(metadata.robots).toBeUndefined()
    expect(metadata.alternates?.canonical).toBe("/produtos?page=2")
  })

  it("sem parâmetros: canonical /produtos", async () => {
    const metadata = await produtos({})

    expect(metadata.robots).toBeUndefined()
    expect(metadata.alternates?.canonical).toBe("/produtos")
    expect(metadata.description).toBeTruthy()
  })
})

describe("metadados de /categoria/[slug]", () => {
  beforeEach(() => {
    getCategoryByHandle.mockReset()
    getCategoryByHandle.mockResolvedValue({
      id: "pcat_1",
      name: "Caixas",
      handle: "caixas",
      description: "",
    })
  })

  it("com filtro: noindex e canonical da categoria", async () => {
    const metadata = await categoria({ cor: "x" })

    expect(metadata.robots).toEqual({ index: false, follow: true })
    expect(metadata.alternates?.canonical).toBe("/categoria/caixas")
  })

  it("sem filtro: indexável, com description mesmo sem a da categoria", async () => {
    const metadata = await categoria({})

    expect(metadata.robots).toBeUndefined()
    expect(metadata.alternates?.canonical).toBe("/categoria/caixas")
    expect(metadata.title).toBe("Caixas")
    expect(metadata.description).toMatch(/Caixas/)
  })
})
