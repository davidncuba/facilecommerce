import { buyerError, type Buyer } from "../buyer"

const pf: Buyer = {
  type: "pf",
  document: "52998224725",
  name: "[FICTÍCIO] Maria",
}

const pj: Buyer = {
  type: "pj",
  document: "11222333000181",
  name: "[FICTÍCIO] João",
  company_name: "[FICTÍCIO] Empresa Ltda",
  icms: "contribuinte",
  state_registration: "123.456.789/0-1",
}

const { state_registration: _, ...pjWithoutRegistration } = pj

describe("buyerError", () => {
  it.each([
    ["PF", pf],
    ["PJ contribuinte com IE", pj],
    ["PJ isento sem IE", { ...pjWithoutRegistration, icms: "isento" }],
    [
      "PJ não contribuinte sem IE",
      { ...pjWithoutRegistration, icms: "nao_contribuinte" },
    ],
  ])("aceita %s", (_case, buyer) => {
    expect(buyerError(buyer)).toBeNull()
  })

  it.each([
    ["ausente", undefined],
    ["nulo", null],
    ["texto", "pf"],
    ["sem tipo", { ...pf, type: undefined }],
    ["sem nome", { ...pf, name: "  " }],
    ["PF com 14 dígitos", { ...pf, document: "11222333000181" }],
    ["CPF inválido", { ...pf, document: "52998224724" }],
    ["CPF com pontuação", { ...pf, document: "529.982.247-25" }],
    ["documento numérico", { ...pf, document: 52998224725 }],
    ["PF com company_name", { ...pf, company_name: "[FICTÍCIO] Ltda" }],
    ["PF com icms", { ...pf, icms: "isento" }],
    ["PF com IE", { ...pf, state_registration: "123" }],
    ["CNPJ inválido", { ...pj, document: "11222333000180" }],
    ["PJ sem company_name", { ...pj, company_name: undefined }],
    ["PJ sem icms", { ...pjWithoutRegistration, icms: undefined }],
    ["PJ com icms desconhecido", { ...pjWithoutRegistration, icms: "outro" }],
    ["PJ contribuinte sem IE", pjWithoutRegistration],
    ["IE com letra", { ...pj, state_registration: "12A45" }],
    ["IE com mais de 20", { ...pj, state_registration: "1".repeat(21) }],
    ["PJ isento com IE", { ...pj, icms: "isento" }],
  ])("recusa %s", (_case, buyer) => {
    expect(buyerError(buyer)).toEqual(expect.any(String))
  })
})
