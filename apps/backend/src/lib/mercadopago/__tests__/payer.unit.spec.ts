import { itemsDescription, mpPayerFrom, readCheckoutExtras } from "../payer"

const buyerPf = { type: "pf", document: "52998224725", name: "Maria da Silva Souza" }
const buyerPj = {
  type: "pj",
  document: "11222333000181",
  name: "João Pereira",
  company_name: "Caixas Ltda",
  icms: "isento",
}

describe("mpPayerFrom", () => {
  it("separa o nome, manda o CPF e o telefone com DDD", () => {
    expect(mpPayerFrom(buyerPf, "(14) 99876-5432")).toEqual({
      first_name: "Maria",
      last_name: "da Silva Souza",
      identification: { type: "CPF", number: "52998224725" },
      phone: { area_code: "14", number: "998765432" },
    })
  })

  it("manda a razão social e o CNPJ na PJ e tira o 55 do país do telefone", () => {
    expect(mpPayerFrom(buyerPj, "+55 11 3456-7890")).toEqual({
      first_name: "Caixas Ltda",
      identification: { type: "CNPJ", number: "11222333000181" },
      phone: { area_code: "11", number: "34567890" },
    })
  })

  it("nome de uma palavra vai sem sobrenome", () => {
    expect(mpPayerFrom({ ...buyerPf, name: "  Maria  " }, undefined)).toEqual({
      first_name: "Maria",
      identification: { type: "CPF", number: "52998224725" },
    })
  })

  it("deixa de fora o que não tem formato válido", () => {
    expect(mpPayerFrom({ type: "pf", document: "123", name: "" }, "12345")).toEqual({})
    expect(mpPayerFrom(undefined, null)).toEqual({})
    expect(mpPayerFrom("x", 42)).toEqual({})
  })
})

describe("itemsDescription", () => {
  it("lista produtos e quantidades", () => {
    expect(
      itemsDescription([
        { title: "Caixa Kraft 20x15", quantity: 2 },
        { title: "Caixa Branca", quantity: 1 },
      ])
    ).toBe("2x Caixa Kraft 20x15, 1x Caixa Branca")
  })

  it("corta em 256 caracteres", () => {
    const text = itemsDescription(
      Array.from({ length: 40 }, (_, i) => ({ title: `Produto número ${i}`, quantity: 3 }))
    )
    expect(text!.length).toBeLessThanOrEqual(256)
    expect(text!.endsWith("…")).toBe(true)
  })

  it("não corta um emoji pela metade", () => {
    const text = itemsDescription([{ title: "a".repeat(250) + "📦📦📦📦📦📦📦", quantity: 1 }])!
    expect(Array.from(text)).toHaveLength(256)
    expect(text).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/)
  })

  it("sem itens válidos não manda descrição", () => {
    expect(itemsDescription([])).toBeUndefined()
    expect(itemsDescription([{ title: "", quantity: 1 }, { title: "A", quantity: 0 }])).toBeUndefined()
  })
})

describe("readCheckoutExtras", () => {
  it("aceita só o formato esperado", () => {
    expect(
      readCheckoutExtras({
        payer: {
          first_name: "Maria",
          last_name: "Souza",
          identification: { type: "CPF", number: "52998224725" },
          phone: { area_code: "14", number: "998765432" },
          email: "outro@x.com",
        },
        item_description: "2x Caixa",
        registration_date: "2026-12-01T10:00:00.000Z",
      })
    ).toEqual({
      payer: {
        first_name: "Maria",
        last_name: "Souza",
        identification: { type: "CPF", number: "52998224725" },
        phone: { area_code: "14", number: "998765432" },
      },
      itemDescription: "2x Caixa",
      registrationDate: "2026-12-01T10:00:00.000Z",
    })
  })

  it("descarta CPF com 14 dígitos e tipo desconhecido", () => {
    expect(
      readCheckoutExtras({ payer: { identification: { type: "CPF", number: "11222333000181" } } })
    ).toEqual({ payer: {} })
    expect(
      readCheckoutExtras({ payer: { identification: { type: "RG", number: "52998224725" } } })
    ).toEqual({ payer: {} })
  })

  it("descarta campos com formato errado", () => {
    expect(
      readCheckoutExtras({
        payer: {
          first_name: 5,
          identification: { type: "CPF", number: "52998224724" },
          phone: { area_code: "1", number: "x" },
        },
        item_description: "a".repeat(300),
        registration_date: "ontem",
      })
    ).toEqual({ payer: {} })
    expect(readCheckoutExtras(undefined)).toEqual({ payer: {} })
  })
})
