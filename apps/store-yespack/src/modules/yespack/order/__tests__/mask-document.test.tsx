import { describe, expect, it } from "vitest"

import { maskDocument } from "../mask-document"

describe("maskDocument", () => {
  it.each([
    ["52998224725", "•••.•••.••7-25"],
    ["11222333000181", "••.•••.•••/•••1-81"],
    // CNPJ alfanumérico da Receita.
    ["12ABC34501DE35", "••.•••.•••/•••E-35"],
  ])("%s → %s", (document, masked) => {
    expect(maskDocument(document)).toBe(masked)
  })

  it("aceita o documento já pontuado sem mostrar mais que 3 caracteres", () => {
    expect(maskDocument("529.982.247-25")).toBe("•••.•••.••7-25")
  })

  it.each(["", "123", "123456789012"])(
    "tamanho que não é CPF nem CNPJ (%s) não mostra nada",
    (document) => {
      expect(maskDocument(document)).toBe("")
    }
  )
})
