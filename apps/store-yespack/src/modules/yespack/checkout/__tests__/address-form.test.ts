import { describe, expect, it } from "vitest"

import {
  addressErrors,
  fromMedusaAddress,
  receiverOf,
  toMedusaAddress,
  UFS,
  type AddressFormValues,
} from "../address-form"

const form: AddressFormValues = {
  postal_code: "01310100",
  street: "Avenida Paulista",
  number: "1000",
  complement: "Sala 1",
  neighborhood: "Bela Vista",
  city: "São Paulo",
  province: "SP",
  ibge_code: "3550308",
}

describe("UFS", () => {
  it("tem as 27 siglas, sem repetir", () => {
    expect(UFS).toHaveLength(27)
    expect(new Set(UFS).size).toBe(27)
    expect(UFS).toContain("DF")
  })
})

describe("toMedusaAddress", () => {
  it("põe número, bairro e IBGE em metadata e o CEP só com dígitos", () => {
    expect(
      toMedusaAddress(
        { ...form, postal_code: "01310-100" },
        { name: "[FICTÍCIO] Maria da Silva" },
        "(11) 98765-4321"
      )
    ).toEqual({
      first_name: "[FICTÍCIO]",
      last_name: "Maria da Silva",
      phone: "11987654321",
      address_1: "Avenida Paulista",
      address_2: "Sala 1",
      city: "São Paulo",
      province: "SP",
      postal_code: "01310100",
      country_code: "br",
      metadata: {
        number: "1000",
        neighborhood: "Bela Vista",
        ibge_code: "3550308",
      },
    })
  })

  it("company só em PJ", () => {
    const pf = toMedusaAddress(form, { name: "Maria" }, "1132654321")
    const pj = toMedusaAddress(
      form,
      { name: "João", company: "[FICTÍCIO] Empresa Ltda" },
      "1132654321"
    )

    expect(pf).not.toHaveProperty("company")
    expect(pj.company).toBe("[FICTÍCIO] Empresa Ltda")
  })

  it("nome sem espaço fica todo em first_name", () => {
    const address = toMedusaAddress(form, { name: "Maria" }, "1132654321")

    expect(address.first_name).toBe("Maria")
    expect(address.last_name).toBe("")
  })

  it("endereço digitado à mão fica sem ibge_code", () => {
    const address = toMedusaAddress(
      { ...form, ibge_code: "" },
      { name: "Maria" },
      "1132654321"
    )

    expect(address.metadata).toEqual({
      number: "1000",
      neighborhood: "Bela Vista",
    })
  })

  it("ida e volta: fromMedusaAddress(toMedusaAddress(x)) devolve x", () => {
    for (const x of [form, { ...form, complement: "", ibge_code: "" }]) {
      expect(
        fromMedusaAddress(toMedusaAddress(x, { name: "Maria" }, "1132654321"))
      ).toEqual(x)
    }
  })
})

describe("fromMedusaAddress", () => {
  it("sem endereço, formulário vazio", () => {
    expect(fromMedusaAddress(null)).toEqual({
      postal_code: "",
      street: "",
      number: "",
      complement: "",
      neighborhood: "",
      city: "",
      province: "",
      ibge_code: "",
    })
  })
})

describe("addressErrors", () => {
  it("endereço completo não tem erro", () => {
    expect(addressErrors(form)).toEqual({})
    expect(addressErrors({ ...form, postal_code: "01310-100" })).toEqual({})
  })

  it("aponta cada campo obrigatório", () => {
    expect(
      addressErrors({
        ...form,
        postal_code: "0131010",
        street: " ",
        number: "",
        neighborhood: "",
        city: "",
        province: "XX",
      })
    ).toEqual({
      postal_code: "Informe o CEP com 8 dígitos.",
      street: "Informe a rua.",
      number: "Informe o número.",
      neighborhood: "Informe o bairro.",
      city: "Informe a cidade.",
      province: "Escolha a UF.",
    })
  })
})

describe("receiverOf", () => {
  it("PF recebe em nome próprio, sem empresa", () => {
    expect(
      receiverOf({ type: "pf", document: "52998224725", name: "Maria" })
    ).toEqual({ name: "Maria" })
  })

  it("PJ leva a razão social em company", () => {
    expect(
      receiverOf({
        type: "pj",
        document: "11222333000181",
        name: "João",
        company_name: "[FICTÍCIO] Empresa Ltda",
        icms: "isento",
      })
    ).toEqual({ name: "João", company: "[FICTÍCIO] Empresa Ltda" })
  })
})
