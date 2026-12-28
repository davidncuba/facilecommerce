import { resolveVariantSpec, toSpecFields } from "../product-specs/resolve"

const kraft = { id: "attrval_1", label: "Kraft", slug: "kraft" }

describe("resolveVariantSpec", () => {
  it("a variante herda do produto o que não sobrescreve", () => {
    const resolved = resolveVariantSpec(
      { min_quantity: 10, step_quantity: 5, grammage_gsm: 300, material: kraft },
      { grammage_gsm: 350 }
    )

    expect(resolved).toMatchObject({
      min_quantity: 10,
      step_quantity: 5,
      grammage_gsm: 350,
      material: kraft,
    })
    expect(resolved.inherited.min_quantity).toBe(true)
    expect(resolved.inherited.material).toBe(true)
    expect(resolved.inherited.grammage_gsm).toBe(false)
  })

  it("sem produto nem variante, usa 1/1 e null", () => {
    const { inherited, ...values } = resolveVariantSpec(null, null)

    expect(values).toEqual({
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
    })
    expect(Object.values(inherited)).toEqual(Array(10).fill(true))
  })
})

describe("toSpecFields", () => {
  it("devolve null sem registro", () => {
    expect(toSpecFields(undefined)).toBeNull()
    expect(toSpecFields(null)).toBeNull()
  })

  it("mantém só os campos da especificação e do atributo", () => {
    const fields = toSpecFields({
      id: "pspec_1",
      created_at: new Date(),
      material: { ...kraft, kind: "material", status: "active" },
      min_quantity: 10,
    })

    expect(fields).toEqual({
      material: kraft,
      color: null,
      window_type: null,
      grammage_gsm: null,
      assembled_length_cm: null,
      assembled_width_cm: null,
      assembled_height_cm: null,
      min_quantity: 10,
      step_quantity: null,
      production_days: null,
    })
  })
})
