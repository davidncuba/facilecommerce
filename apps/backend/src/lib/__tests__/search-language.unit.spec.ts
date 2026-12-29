import { searchLanguage } from "../search/language"

describe("língua da busca", () => {
  it("usa português para locales pt", () => {
    expect(searchLanguage("pt-BR")).toBe("portuguese")
    expect(searchLanguage("pt")).toBe("portuguese")
  })

  it("usa inglês para os demais", () => {
    expect(searchLanguage("en-GB")).toBe("english")
  })
})
