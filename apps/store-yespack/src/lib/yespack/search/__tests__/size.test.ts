import { describe, expect, it } from "vitest"

import { sizeLabel, sizeVolume } from "../size"

describe("sizeLabel", () => {
  it("escreve a medida como o card", () => {
    expect(sizeLabel("15.5x12x4")).toBe("15,5×12×4 cm")
    expect(sizeLabel("8x8x3")).toBe("8×8×3 cm")
  })

  it("devolve a própria chave quando ela não é uma medida", () => {
    expect(sizeLabel("abc")).toBe("abc")
  })
})

describe("sizeVolume", () => {
  it("multiplica os três lados", () => {
    expect(sizeVolume("15.5x12x4")).toBe(744)
    expect(sizeVolume("8x8x3")).toBe(192)
  })

  it("põe chave inválida no fim", () => {
    expect(sizeVolume("abc")).toBe(Number.POSITIVE_INFINITY)
  })
})
