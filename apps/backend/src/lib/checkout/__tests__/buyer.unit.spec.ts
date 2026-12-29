import { buyerError, phoneError, type Buyer } from "../buyer"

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
    ["PJ com CNPJ alfanumérico", { ...pj, document: "12ABC34501DE35" }],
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
    ["CNPJ minúsculo", { ...pj, document: "12abc34501de35" }],
    ["CNPJ com pontuação", { ...pj, document: "12.ABC.345/01DE-35" }],
    ["CPF com letra", { ...pf, document: "5299822472A" }],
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

describe("phoneError", () => {
  it.each(["1134567890", "11987654321", "(11) 98765-4321"])(
    "aceita %s",
    (phone) => {
      expect(phoneError(phone)).toBeNull()
    }
  )

  it.each([undefined, null, "", "987654321", "551198765432", 11987654321])(
    "recusa %s",
    (phone) => {
      expect(phoneError(phone)).toBe("Informe um telefone com DDD.")
    }
  )
})
