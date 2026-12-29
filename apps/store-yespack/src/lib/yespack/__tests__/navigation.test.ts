import { beforeEach, describe, expect, it, vi } from "vitest"

const listCategories = vi.fn()
const isWholesaleEnabled = vi.fn()

vi.mock("@lib/data/categories", () => ({
  listCategories: (...args: unknown[]) => listCategories(...args),
}))
vi.mock("../wholesale", () => ({
  isWholesaleEnabled: () => isWholesaleEnabled(),
}))

const { getStoreNavigation } = await import("../navigation")

describe("getStoreNavigation", () => {
  beforeEach(() => {
    listCategories.mockReset()
    isWholesaleEnabled.mockReset()
    isWholesaleEnabled.mockResolvedValue(true)
  })

  it("ordena as categorias de nível 1 pelo rank", async () => {
    listCategories.mockResolvedValue([
      { id: "b", name: "Bolos", handle: "bolos", rank: 2, parent_category_id: null },
      { id: "a", name: "Doces", handle: "doces", rank: 1, parent_category_id: null },
      { id: "c", name: "Filha", handle: "filha", rank: 0, parent_category_id: "a" },
    ])

    await expect(getStoreNavigation()).resolves.toEqual({
      categories: [
        { label: "Doces", href: "/categoria/doces" },
        { label: "Bolos", href: "/categoria/bolos" },
      ],
      wholesale: true,
    })
  })

  it("se as categorias falham, a navegação fica sem elas e a página não cai", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    listCategories.mockRejectedValue(new Error("fetch failed"))

    await expect(getStoreNavigation()).resolves.toEqual({
      categories: [],
      wholesale: true,
    })
    expect(error).toHaveBeenCalled()
    error.mockRestore()
  })
})
