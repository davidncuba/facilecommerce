import { beforeEach, describe, expect, it, vi } from "vitest"

const fetch = vi.fn()

vi.mock("@lib/config", () => ({
  sdk: { client: { fetch: (...args: unknown[]) => fetch(...args) } },
}))
vi.mock("../cookies", () => ({
  getAuthHeaders: async () => ({}),
  getCacheOptions: async (tag: string) => ({ tags: [`${tag}-abc`] }),
}))
vi.mock("../regions", () => ({
  getRegion: async () => ({ id: "reg_br" }),
  retrieveRegion: async () => ({ id: "reg_br" }),
}))

import { getCategoryByHandle, listCategories } from "../categories"
import {
  getCollectionByHandle,
  listCollections,
  retrieveCollection,
} from "../collections"
import { listProducts } from "../products"

const lastNext = () => fetch.mock.calls.at(-1)?.[1]?.next

describe("cache do catálogo", () => {
  beforeEach(() => {
    fetch.mockReset()
    fetch.mockResolvedValue({
      products: [],
      count: 0,
      collections: [],
      collection: {},
      product_categories: [],
    })
  })

  it.each([
    ["listProducts", () => listProducts({ countryCode: "br" }), "products"],
    ["listCategories", () => listCategories(), "categories"],
    [
      "getCategoryByHandle",
      () => getCategoryByHandle(["docinhos"]),
      "categories",
    ],
    [
      "getCollectionByHandle",
      () => getCollectionByHandle("destaque"),
      "collections",
    ],
    ["listCollections", () => listCollections(), "collections"],
    ["retrieveCollection", () => retrieveCollection("pcol_1"), "collections"],
  ])("%s revalida em 300 s e mantém a tag", async (_, call, tag) => {
    await call()

    expect(lastNext()).toEqual({ tags: [`${tag}-abc`], revalidate: 300 })
  })
})
