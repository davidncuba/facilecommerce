import { beforeEach, describe, expect, it, vi } from "vitest"

const fetch = vi.fn()

vi.mock("@lib/config", () => ({
  sdk: { client: { fetch: (...args: unknown[]) => fetch(...args) } },
}))
vi.mock("@lib/data/cookies", () => ({
  getAuthHeaders: async () => ({}),
  getCacheOptions: async () => ({}),
}))

import {
  getStoreTiers,
  getVariantTiers,
  isWholesaleEnabled,
} from "../wholesale"

describe("isWholesaleEnabled", () => {
  beforeEach(() => {
    fetch.mockReset()
  })

  it("é true quando o backend traz ao menos uma faixa", async () => {
    fetch.mockResolvedValue({
      tiers: [{ min_quantity: 50, max_quantity: null, discount_percent: 10 }],
    })

    await expect(isWholesaleEnabled()).resolves.toBe(true)
    expect(fetch).toHaveBeenCalledWith(
      "/store/wholesale/tiers",
      expect.anything()
    )
  })

  it("é false com a flag desligada (lista vazia)", async () => {
    fetch.mockResolvedValue({ tiers: [] })

    await expect(isWholesaleEnabled()).resolves.toBe(false)
  })

  it("é false quando a API falha", async () => {
    fetch.mockRejectedValue(new Error("offline"))

    await expect(isWholesaleEnabled()).resolves.toBe(false)
  })
})

describe("getStoreTiers", () => {
  it("converte e ordena as faixas", async () => {
    fetch.mockReset()
    fetch.mockResolvedValue({
      tiers: [
        { min_quantity: 100, max_quantity: null, discount_percent: 15 },
        { min_quantity: 50, max_quantity: 99, discount_percent: 10 },
      ],
    })

    await expect(getStoreTiers()).resolves.toEqual([
      { minQuantity: 50, maxQuantity: 99, discountPercent: 10 },
      { minQuantity: 100, maxQuantity: null, discountPercent: 15 },
    ])
  })
})

describe("getVariantTiers", () => {
  beforeEach(() => {
    fetch.mockReset()
  })

  const ids = Array.from({ length: 230 }, (_, i) => `variant_${i}`)

  it("consulta em lotes de 100", async () => {
    fetch.mockResolvedValue({ variants: [] })

    await getVariantTiers(ids)

    expect(fetch).toHaveBeenCalledTimes(3)
    const sent = fetch.mock.calls.map(([path, init]) => {
      expect(path).toBe("/store/wholesale/variants")
      return (init as { query: { ids: string } }).query.ids.split(",")
    })
    expect(sent.map((batch) => batch.length)).toEqual([100, 100, 30])
    expect(sent.flat()).toEqual(ids)
  })

  it("não chama a API sem ids", async () => {
    await expect(getVariantTiers([])).resolves.toEqual(new Map())
    expect(fetch).not.toHaveBeenCalled()
  })

  it("converte para o formato do ui, ordenado", async () => {
    fetch.mockResolvedValue({
      variants: [
        {
          variant_id: "v1",
          tiers: [
            { min_quantity: 100, max_quantity: null, amount: 1.5 },
            { min_quantity: 50, max_quantity: 99, amount: 1.8 },
          ],
        },
      ],
    })

    const tiers = await getVariantTiers(["v1"])

    expect(tiers.get("v1")).toEqual([
      { minQuantity: 50, maxQuantity: 99, unitAmount: 1.8 },
      { minQuantity: 100, maxQuantity: null, unitAmount: 1.5 },
    ])
  })

  it("com o atacado desligado devolve um Map vazio", async () => {
    fetch.mockResolvedValue({ variants: [{ variant_id: "v1", tiers: [] }] })

    await expect(getVariantTiers(["v1"])).resolves.toEqual(new Map())
  })
})
