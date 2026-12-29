import { describe, expect, it } from "vitest"

import {
  isValidCnpj,
  isValidCpf,
  normalizeCnpj,
  onlyDigits,
} from "../br-documents"

// Mesmos vetores de apps/backend/src/lib/checkout/__tests__/br-documents.unit.spec.ts.
describe("onlyDigits", () => {
  it("tira a pontuação", () => {
    expect(onlyDigits("11.222.333/0001-81")).toBe("11222333000181")
  })
})

describe("normalizeCnpj", () => {
  it("tira a pontuação e põe as letras em maiúsculas", () => {
    expect(normalizeCnpj("12.abc.345/01de-35")).toBe("12ABC34501DE35")
  })
})

describe("isValidCpf", () => {
  it.each(["529.982.247-25", "52998224725"])("aceita %s", (value) => {
    expect(isValidCpf(value)).toBe(true)
  })

  it.each(["52998224724", "11111111111", "123"])("recusa %s", (value) => {
    expect(isValidCpf(value)).toBe(false)
  })
})

describe("isValidCnpj", () => {
  it("aceita 11.222.333/0001-81", () => {
    expect(isValidCnpj("11.222.333/0001-81")).toBe(true)
  })

  // Alfanumérico: cada caractere vale o código ASCII menos 48.
  it.each(["12ABC34501DE35", "12.ABC.345/01DE-35", "12.abc.345/01de-35"])(
    "aceita o alfanumérico %s",
    (value) => {
      expect(isValidCnpj(value)).toBe(true)
    }
  )

  it.each([
    "11222333000180",
    "00000000000000",
    "AAAAAAAAAAAAAA",
    "12ABC34501DE36",
    "12ABC34501DEA5",
    "12ABC34501DE35#",
  ])("recusa %s", (value) => {
    expect(isValidCnpj(value)).toBe(false)
  })
})
