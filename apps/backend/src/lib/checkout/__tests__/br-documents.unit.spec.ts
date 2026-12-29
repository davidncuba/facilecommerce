import { isValidCnpj, isValidCpf, onlyDigits } from "../br-documents"

describe("onlyDigits", () => {
  it("tira a pontuação", () => {
    expect(onlyDigits("11.222.333/0001-81")).toBe("11222333000181")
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

  it.each(["11222333000180", "00000000000000"])("recusa %s", (value) => {
    expect(isValidCnpj(value)).toBe(false)
  })
})
