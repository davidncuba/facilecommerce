import {
  buildVolumes,
  MAX_VOLUME_KG,
  ShippingUnit,
  unitWeightGrams,
  Volume,
} from "../volumes"

const unit = (overrides: Partial<ShippingUnit> = {}): ShippingUnit => ({
  variant_id: "var_1",
  quantity: 1,
  length_cm: 30,
  width_cm: 20,
  thickness_cm: 0.04,
  weight_g: 18,
  grammage_gsm: 300,
  unit_price: 1,
  production_days: null,
  ...overrides,
})

// n unidades de 100 g, para montar pesos totais exatos
const grams = (total: number) =>
  unit({ weight_g: 100, quantity: total / 100 })

const volumesOf = (units: ShippingUnit[]): Volume[] => {
  const result = buildVolumes(units)
  if (result.ok === false) {
    throw new Error(`não cotável: ${result.missing_variant_ids}`)
  }
  return result.volumes
}

describe("unitWeightGrams", () => {
  it("usa weight_g quando maior que zero", () => {
    expect(unitWeightGrams(unit({ weight_g: 25 }))).toBe(25)
  })

  it("sem peso, calcula pela área da folha vezes a gramatura", () => {
    expect(unitWeightGrams(unit({ weight_g: null }))).toBe(18)
    expect(unitWeightGrams(unit({ weight_g: 0 }))).toBe(18)
  })

  it("sem peso e sem gramatura ou sem folha, devolve null", () => {
    expect(
      unitWeightGrams(unit({ weight_g: null, grammage_gsm: null }))
    ).toBeNull()
    expect(
      unitWeightGrams(unit({ weight_g: null, length_cm: null }))
    ).toBeNull()
  })
})

describe("buildVolumes", () => {
  it("monta um volume com as medidas da folha e a soma das espessuras", () => {
    expect(volumesOf([unit({ quantity: 1000 })])).toEqual([
      {
        weight_kg: 18,
        length_cm: 30,
        width_cm: 20,
        height_cm: 40,
        insurance_value: 1000,
      },
    ])
  })

  it("não sobe um quilo nem um centímetro por erro de ponto flutuante", () => {
    const [volume] = volumesOf([
      unit({ quantity: 1000, weight_g: null, thickness_cm: 0.07 }),
    ])
    expect(volume.weight_kg).toBe(18)
    expect(volume.height_cm).toBe(70)
  })

  it("altura mínima de 1 cm, inclusive sem espessura", () => {
    expect(volumesOf([unit()])[0].height_cm).toBe(1)
    expect(volumesOf([unit({ thickness_cm: null })])[0].height_cm).toBe(1)
  })

  it("arredonda o peso para cima ao quilo inteiro", () => {
    expect(volumesOf([grams(800)])[0].weight_kg).toBe(1)
    expect(volumesOf([grams(28900)])[0].weight_kg).toBe(29)
  })

  it.each([
    [35000, 2],
    [65000, 3],
    [30000, 1],
  ])("%i g viram %i volumes de pesos parecidos", (total, count) => {
    const volumes = volumesOf([grams(total)])
    const weights = volumes.map((v) => v.weight_kg)
    expect(volumes).toHaveLength(count)
    expect(Math.max(...weights)).toBeLessThanOrEqual(MAX_VOLUME_KG)
    expect(Math.max(...weights) - Math.min(...weights)).toBeLessThanOrEqual(1)
  })

  it("30 001 g passam do limite e viram 2 volumes", () => {
    const volumes = volumesOf([
      grams(30000),
      unit({ variant_id: "var_2", weight_g: 1 }),
    ])
    expect(volumes).toHaveLength(2)
  })

  it("soma um volume quando a repartição não cabe em ceil(total / 30)", () => {
    const volumes = volumesOf([unit({ weight_g: 20000, quantity: 3 })])
    expect(volumes.map((v) => v.weight_kg)).toEqual([20, 20, 20])
  })

  it("modelos juntos usam o maior comprimento e a maior largura", () => {
    const volumes = volumesOf([
      unit({ variant_id: "var_1", length_cm: 30, width_cm: 12 }),
      unit({ variant_id: "var_2", length_cm: 15, width_cm: 20 }),
    ])
    expect(volumes).toHaveLength(1)
    expect(volumes[0]).toMatchObject({ length_cm: 30, width_cm: 20 })
  })

  it("seguro é proporcional ao peso e soma o valor dos itens", () => {
    const volumes = volumesOf([
      unit({ weight_g: 20000, quantity: 3, unit_price: 33.335 }),
    ])
    const total = volumes.reduce((sum, v) => sum + v.insurance_value, 0)
    expect(volumes.map((v) => v.insurance_value)).toEqual([33.34, 33.34, 33.33])
    expect(total).toBeCloseTo(100.01, 2)

    const uneven = volumesOf([
      unit({ variant_id: "var_1", weight_g: 30000, unit_price: 10 }),
      unit({ variant_id: "var_2", weight_g: 10000, unit_price: 70 }),
    ])
    expect(uneven.map((v) => v.insurance_value)).toEqual([60, 20])
  })

  it("prazo de produção é o maior entre os itens, com null valendo 0", () => {
    expect(
      buildVolumes([
        unit({ production_days: 3 }),
        unit({ variant_id: "var_2", production_days: 7 }),
        unit({ variant_id: "var_3", production_days: null }),
      ])
    ).toMatchObject({ ok: true, production_days: 7 })
    expect(buildVolumes([unit()])).toMatchObject({ production_days: 0 })
  })

  it("item sem folha ou sem peso calculável não é cotável", () => {
    expect(
      buildVolumes([
        unit(),
        unit({ variant_id: "var_2", length_cm: null }),
        unit({ variant_id: "var_3", width_cm: null }),
        unit({ variant_id: "var_4", weight_g: null, grammage_gsm: null }),
      ])
    ).toEqual({
      ok: false,
      missing_variant_ids: ["var_2", "var_3", "var_4"],
    })
  })

  it("uma unidade sozinha acima de 30 kg não é cotável", () => {
    expect(buildVolumes([unit({ weight_g: 30001 })])).toEqual({
      ok: false,
      missing_variant_ids: ["var_1"],
    })
  })
})
