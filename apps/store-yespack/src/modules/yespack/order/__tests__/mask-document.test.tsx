import { describe, expect, it } from "vitest"

import { documentEnd, maskDocument } from "../mask-document"

describe("maskDocument", () => {
  it.each([
    ["pf", "725", "•••.•••.••7-25"],
    ["pj", "181", "••.•••.•••/•••1-81"],
    // CNPJ alfanumérico da Receita.
    ["pj", "E35", "••.•••.•••/•••E-35"],
  ] as const)("%s terminado em %s → %s", (type, end, masked) => {
    expect(maskDocument(type, end)).toBe(masked)
  })

  it("põe o fim do documento em maiúsculas", () => {
    expect(maskDocument("pj", "e35")).toBe("••.•••.•••/•••E-35")
  })

  it.each(["", "25", "7250"])(
    "fim que não tem 3 caracteres (%s) não mostra nada",
    (end) => {
      expect(maskDocument("pf", end)).toBe("")
    }
  )
})

describe("documentEnd", () => {
  it.each([
    ["pf", "52998224725", "725"],
    ["pf", "529.982.247-25", "725"],
    ["pj", "11222333000181", "181"],
    ["pj", "12abc34501de35", "E35"],
  ] as const)("%s %s → %s", (type, document, end) => {
    expect(documentEnd(type, document)).toBe(end)
  })

  it.each([
    ["pf", "11222333000181"],
    ["pj", "52998224725"],
    ["pf", "123"],
  ] as const)(
    "documento do tamanho errado para o tipo (%s %s) não dá fim",
    (type, document) => {
      expect(documentEnd(type, document)).toBe("")
    }
  )
})
