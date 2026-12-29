import { describe, expect, it, vi } from "vitest"

import type { AddressFormValues } from "../address-form"

vi.mock("../actions", () => ({}))

const { applyLookup } = await import("../address-section")

const empty: AddressFormValues = {
  postal_code: "01310100",
  street: "",
  number: "1000",
  complement: "",
  neighborhood: "",
  city: "",
  province: "",
  ibge_code: "",
}

const cep = {
  postal_code: "01310100",
  street: "Avenida Paulista",
  neighborhood: "Bela Vista",
  city: "São Paulo",
  state: "sp",
  ibge_code: "3550308",
}

describe("applyLookup", () => {
  it("cidade e UF da consulta: guarda o código IBGE", () => {
    expect(applyLookup(empty, {}, cep)).toMatchObject({
      city: "São Paulo",
      province: "SP",
      ibge_code: "3550308",
    })
  })

  it("mesma cidade com a UF que o cliente escolheu: sem código IBGE", () => {
    // Cidade e UF digitadas antes da consulta, que não as troca.
    const typed = { ...empty, city: "São Paulo", province: "RJ" }

    expect(applyLookup(typed, {}, cep)).toMatchObject({
      city: "São Paulo",
      province: "RJ",
      ibge_code: "",
    })
  })

  it("outra cidade que o cliente digitou: sem código IBGE", () => {
    const typed = { ...empty, city: "Osasco", province: "SP" }

    expect(applyLookup(typed, {}, cep).ibge_code).toBe("")
  })
})
