import {
  attributeValueInputSchema,
  slugifyAttribute,
  specInputSchema,
} from "../validation"

const errors = (input: unknown) =>
  specInputSchema.safeParse(input).error?.issues.map((i) => i.message).join(" ") ?? ""

it("gera o slug sem acento, minúsculo e com hífens", () => {
  expect(slugifyAttribute("Papel Cartão")).toBe("papel-cartao")
  expect(slugifyAttribute("  Azul   Céu ")).toBe("azul-ceu")
})
it("aceita mínimo múltiplo do passo", () => {
  expect(specInputSchema.safeParse({ min_quantity: 10, step_quantity: 5 }).success).toBe(true)
})
it("recusa mínimo que não é múltiplo do passo", () => {
  expect(errors({ min_quantity: 10, step_quantity: 4 })).toContain("múltiplo")
})
it("recusa números fora das regras", () => {
  for (const input of [
    { min_quantity: 0 },
    { step_quantity: 1.5 },
    { grammage_gsm: -1 },
    { production_days: -1 },
    { assembled_length_cm: 0 },
    { assembled_width_cm: 1.234 },
  ]) {
    expect(specInputSchema.safeParse(input).success).toBe(false)
  }
})
it("aceita produção de 0 dias (sai na hora)", () => {
  expect(specInputSchema.safeParse({ production_days: 0 }).success).toBe(true)
})
it("aceita medidas com até 2 casas", () => {
  const input = { assembled_length_cm: 10.25, assembled_width_cm: 0.07, assembled_height_cm: 3 }
  expect(specInputSchema.safeParse(input).data).toEqual(input)
})
it("aceita tudo null", () => {
  const input = {
    material_id: null,
    color_id: null,
    window_type_id: null,
    grammage_gsm: null,
    assembled_length_cm: null,
    assembled_width_cm: null,
    assembled_height_cm: null,
    min_quantity: null,
    step_quantity: null,
    production_days: null,
  }
  expect(specInputSchema.safeParse(input).data).toEqual(input)
})
it("valida o valor de atributo", () => {
  expect(attributeValueInputSchema.safeParse({ kind: "material", label: "Kraft" }).success).toBe(true)
  expect(attributeValueInputSchema.safeParse({ kind: "size", label: "Kraft" }).success).toBe(false)
  expect(attributeValueInputSchema.safeParse({ kind: "color", label: "  " }).success).toBe(false)
})

describe("specInputSchema: limites", () => {
  it.each([
    ["assembled_length_cm"],
    ["assembled_width_cm"],
    ["assembled_height_cm"],
  ])("limita %s a 9999.99", (field) => {
    expect(specInputSchema.safeParse({ [field]: 9999.99 }).success).toBe(true)
    expect(specInputSchema.safeParse({ [field]: 10000 }).success).toBe(false)
  })

  it.each([
    ["grammage_gsm"],
    ["min_quantity"],
    ["step_quantity"],
    ["production_days"],
  ])("limita %s a 100000", (field) => {
    expect(specInputSchema.safeParse({ [field]: 100000 }).success).toBe(true)
    expect(specInputSchema.safeParse({ [field]: 100001 }).success).toBe(false)
    expect(specInputSchema.safeParse({ [field]: 1e12 }).success).toBe(false)
  })
})
