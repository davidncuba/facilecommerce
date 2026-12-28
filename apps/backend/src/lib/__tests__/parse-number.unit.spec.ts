import { parseNumber } from "../../admin/lib/parse-number"

describe("parseNumber (campos numéricos do admin)", () => {
  it.each([
    ["1.000", 1000],
    ["2.000", 2000],
    ["1.500", 1500],
    ["1.500,00", 1500],
    ["1.234.567", 1234567],
    ["1.5", 1.5],
    ["0.500", 0.5],
    ["0.5", 0.5],
    ["1.5", 1.5],
    ["0.500", 0.5],
    ["0.5", 0.5],
    ["2,25", 2.25],
    ["10", 10],
    [" 10 ", 10],
  ])("lê %j como %d", (text, expected) => {
    expect(parseNumber(text)).toBe(expected)
  })

  it("vazio é null", () => {
    expect(parseNumber("")).toBeNull()
    expect(parseNumber("  ")).toBeNull()
  })

  it.each(["abc", "1,5,5", "1.00.000"])("%j é inválido", (text) => {
    expect(parseNumber(text)).toBeNaN()
  })
})
