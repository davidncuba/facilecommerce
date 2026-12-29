import { beforeEach, describe, expect, it, vi } from "vitest"

const fetch = vi.fn()

vi.mock("@lib/config", () => ({
  sdk: { client: { fetch: (...args: unknown[]) => fetch(...args) } },
}))
vi.mock("@lib/data/cookies", () => ({
  getAuthHeaders: async () => ({}),
  getCacheOptions: async () => ({}),
}))

import { getProductSpecs } from "../specs"

const empty = {
  material: null,
  color: null,
  window_type: null,
  grammage_gsm: null,
  assembled_length_cm: null,
  assembled_width_cm: null,
  assembled_height_cm: null,
  min_quantity: 1,
  step_quantity: 1,
  production_days: null,
}

describe("getProductSpecs", () => {
  beforeEach(() => {
    fetch.mockReset()
  })

  it("converte a especificação e as medidas de cada variante", async () => {
    const ref = (label: string) => ({ id: label, label, slug: label })
    fetch.mockResolvedValue({
      variants: [
        {
          variant_id: "v1",
          spec: {
            material: ref("Kraft"),
            color: ref("Pardo"),
            window_type: ref("Sem visor"),
            grammage_gsm: 300,
            assembled_length_cm: 15.5,
            assembled_width_cm: 12,
            assembled_height_cm: 4,
            min_quantity: 10,
            step_quantity: 5,
            production_days: 3,
          },
          weight: 50,
          length: 30,
          width: 20,
          height: 2,
        },
        {
          variant_id: "v2",
          spec: { ...empty, assembled_length_cm: 10 },
          weight: null,
          length: 30,
          width: null,
          height: 2,
        },
      ],
    })

    const specs = await getProductSpecs("prod_1")

    expect(fetch).toHaveBeenCalledWith(
      "/store/products/prod_1/specs",
      expect.anything()
    )
    expect(specs.get("v1")).toEqual({
      minQuantity: 10,
      stepQuantity: 5,
      productionDays: 3,
      material: "Kraft",
      color: "Pardo",
      windowType: "Sem visor",
      grammageGsm: 300,
      assembled: { length: 15.5, width: 12, height: 4 },
      shipping: { length: 30, width: 20, height: 2 },
    })
    expect(specs.get("v2")).toEqual({
      minQuantity: 1,
      stepQuantity: 1,
      productionDays: null,
      material: null,
      color: null,
      windowType: null,
      grammageGsm: null,
      assembled: null,
      shipping: null,
    })
  })
})
