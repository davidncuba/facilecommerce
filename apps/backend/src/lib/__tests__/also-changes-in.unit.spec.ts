import { alsoChangesIn } from "../../admin/lib/also-changes-in"

describe("alsoChangesIn (aviso da troca de valor compartilhado)", () => {
  const products = (...titles: string[]) =>
    titles.map((title, index) => ({ id: `prod_${index}`, title }))

  it("sem outros produtos não tem aviso", () => {
    expect(alsoChangesIn([])).toBeNull()
  })

  it("lista até 3 títulos", () => {
    expect(alsoChangesIn(products("Caixa A"))).toBe("Também muda em: Caixa A")
    expect(alsoChangesIn(products("Caixa A", "Caixa B", "Caixa C"))).toBe(
      "Também muda em: Caixa A, Caixa B, Caixa C"
    )
  })

  it("passando de 3, conta o resto em +N", () => {
    expect(
      alsoChangesIn(products("Caixa A", "Caixa B", "Caixa C", "Caixa D", "Caixa E"))
    ).toBe("Também muda em: Caixa A, Caixa B, Caixa C +2")
  })
})
