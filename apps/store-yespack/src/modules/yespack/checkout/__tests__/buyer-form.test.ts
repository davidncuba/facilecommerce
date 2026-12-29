import { describe, expect, it } from "vitest"

import {
  emailError,
  fromBuyer,
  phoneError,
  toBuyer,
  type BuyerFormValues,
} from "../buyer-form"

const empty: BuyerFormValues = {
  type: "pf",
  name: "",
  document: "",
  company_name: "",
  icms: "",
  state_registration: "",
}

const pfForm: BuyerFormValues = {
  ...empty,
  name: " [FICTÍCIO] Maria ",
  document: "529.982.247-25",
}

const pjForm: BuyerFormValues = {
  type: "pj",
  name: "[FICTÍCIO] João",
  document: "12.abc.345/01de-35",
  company_name: "[FICTÍCIO] Empresa Ltda",
  icms: "contribuinte",
  state_registration: "123.456.789/0-1",
}

describe("toBuyer", () => {
  it("PF: documento só com dígitos e nome sem espaços nas pontas", () => {
    expect(toBuyer(pfForm)).toEqual({
      ok: true,
      buyer: {
        type: "pf",
        document: "52998224725",
        name: "[FICTÍCIO] Maria",
      },
    })
  })

  it("PJ contribuinte: CNPJ em maiúsculas sem pontuação e com a IE", () => {
    expect(toBuyer(pjForm)).toEqual({
      ok: true,
      buyer: {
        type: "pj",
        document: "12ABC34501DE35",
        name: "[FICTÍCIO] João",
        company_name: "[FICTÍCIO] Empresa Ltda",
        icms: "contribuinte",
        state_registration: "123.456.789/0-1",
      },
    })
  })

  it("PF → PJ: campos da PF que sobraram não vazam", () => {
    const result = toBuyer({ ...pjForm, icms: "isento" })

    expect(result).toEqual({
      ok: true,
      buyer: {
        type: "pj",
        document: "12ABC34501DE35",
        name: "[FICTÍCIO] João",
        company_name: "[FICTÍCIO] Empresa Ltda",
        icms: "isento",
      },
    })
  })

  it("PJ → PF: razão social, ICMS e IE preenchidos antes saem do buyer", () => {
    const result = toBuyer({
      ...pjForm,
      type: "pf",
      document: "52998224725",
    })

    expect(result.ok).toBe(true)
    const buyer = result.ok ? result.buyer : {}
    expect(buyer).toEqual({
      type: "pf",
      document: "52998224725",
      name: "[FICTÍCIO] João",
    })
    expect(Object.keys(buyer)).toEqual(["type", "document", "name"])
  })

  it("PJ contribuinte sem IE: erro no campo state_registration", () => {
    expect(toBuyer({ ...pjForm, state_registration: " " })).toEqual({
      ok: false,
      errors: {
        state_registration:
          "Informe a inscrição estadual: até 20 números, pontos, traços ou barras.",
      },
    })
  })

  it.each([
    ["IE com letra", { state_registration: "12A45" }, "state_registration"],
    ["IE com mais de 20", { state_registration: "1".repeat(21) }, "state_registration"],
    ["PJ sem razão social", { company_name: "  " }, "company_name"],
    ["PJ sem ICMS", { icms: "" as const }, "icms"],
    ["CNPJ inválido", { document: "12ABC34501DE36" }, "document"],
    ["sem nome", { name: " " }, "name"],
  ])("PJ: %s", (_case, change, field) => {
    const result = toBuyer({ ...pjForm, ...change })

    expect(result.ok).toBe(false)
    expect(result.ok ? {} : result.errors).toEqual({
      [field]: expect.any(String),
    })
  })

  it.each(["52998224724", "11111111111", "", "11222333000181"])(
    "PF recusa o CPF %j",
    (document) => {
      const result = toBuyer({ ...pfForm, document })

      expect(result).toEqual({
        ok: false,
        errors: { document: expect.stringMatching(/CPF/) },
      })
    }
  )

  it("tipo desconhecido é erro no campo type", () => {
    const result = toBuyer({ ...pfForm, type: "" as "pf" })

    expect(result.ok).toBe(false)
    expect(result.ok ? {} : result.errors).toHaveProperty("type")
  })
})

describe("fromBuyer", () => {
  it("reabre o formulário a partir do buyer salvo", () => {
    expect(
      fromBuyer({
        type: "pj",
        document: "12ABC34501DE35",
        name: "[FICTÍCIO] João",
        company_name: "[FICTÍCIO] Empresa Ltda",
        icms: "isento",
      })
    ).toEqual({
      type: "pj",
      document: "12ABC34501DE35",
      name: "[FICTÍCIO] João",
      company_name: "[FICTÍCIO] Empresa Ltda",
      icms: "isento",
      state_registration: "",
    })
  })

  it("sem buyer, formulário vazio de PF", () => {
    expect(fromBuyer(undefined)).toEqual(empty)
    expect(fromBuyer({ type: "outro", icms: "x", name: 3 })).toEqual(empty)
  })

  it("ida e volta", () => {
    const result = toBuyer(pjForm)
    expect(result.ok && toBuyer(fromBuyer(result.buyer))).toEqual(result)
  })
})

describe("phoneError", () => {
  it.each(["(11) 98765-4321", "1132654321"])("aceita %s", (phone) => {
    expect(phoneError(phone)).toBeNull()
  })

  it.each(["987654321", "551198765432", ""])("recusa %j", (phone) => {
    expect(phoneError(phone)).toBe("Informe um telefone com DDD.")
  })
})

describe("emailError", () => {
  it("aceita um e-mail", () => {
    expect(emailError(" maria@example.com ")).toBeNull()
  })

  it.each(["", "maria", "maria@", "maria @example.com"])("recusa %j", (email) => {
    expect(emailError(email)).toBe("Informe um e-mail válido.")
  })
})
