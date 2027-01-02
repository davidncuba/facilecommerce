import {
  assertProfileMatchesEnv,
  loadStoreProfile,
  mercadoPagoBrand,
  StoreProfileError,
} from "../store-profile"
import { writeFileSync, mkdtempSync } from "fs"
import { join } from "path"
import { tmpdir } from "os"

const dir = mkdtempSync(join(tmpdir(), "profile-"))
const write = (name: string, content: string) => { const p = join(dir, name); writeFileSync(p, content); return p }

describe("loadStoreProfile", () => {
  it("carrega o perfil da yespack", () => {
    const p = loadStoreProfile(join(__dirname, "../../../../../stores/yespack/profile.json"))
    expect(p.slug).toBe("yespack")
    expect(p.currency).toBe("brl")
    expect(p.region.countries).toEqual(["br"])
    expect(p.locale).toBe("pt-BR")
  })
  it("falha sem caminho", () => {
    expect(() => loadStoreProfile(undefined)).toThrow(/STORE_PROFILE_PATH/)
  })
  it("falha com arquivo inexistente citando o caminho", () => {
    expect(() => loadStoreProfile("/nao/existe.json")).toThrow(/\/nao\/existe\.json/)
  })
  it("falha com JSON inválido", () => {
    expect(() => loadStoreProfile(write("bad.json", "{"))).toThrow(StoreProfileError)
  })
  it("falha citando o campo inválido", () => {
    const p = write("cur.json", JSON.stringify({ ...require("../../../../../stores/yespack/profile.json"), currency: "BRL" }))
    expect(() => loadStoreProfile(p)).toThrow(/currency/)
  })
  it("falha citando o caminho do campo aninhado e o arquivo", () => {
    const base = require("../../../../../stores/yespack/profile.json")
    const p = write("nested.json", JSON.stringify({ ...base, region: { ...base.region, countries: ["BRA"] } }))
    expect(() => loadStoreProfile(p)).toThrow("region.countries.0")
    expect(() => loadStoreProfile(p)).toThrow(p)
  })
  it("lê os títulos das opções de Atributo e aceita o perfil sem eles", () => {
    const base = require("../../../../../stores/yespack/profile.json")
    expect(loadStoreProfile(write("opts.json", JSON.stringify(base))).attributeOptions).toEqual({
      color: "Cor",
      window_type: "Visor",
    })
    const { attributeOptions: _, ...without } = base
    expect(loadStoreProfile(write("no-opts.json", JSON.stringify(without))).attributeOptions).toBeUndefined()
  })
  it("rejeita tipo desconhecido em attributeOptions", () => {
    const base = require("../../../../../stores/yespack/profile.json")
    const p = write("bad-opts.json", JSON.stringify({ ...base, attributeOptions: { material: "Material" } }))
    expect(() => loadStoreProfile(p)).toThrow(/attributeOptions/)
  })
  it("rejeita chave desconhecida", () => {
    const p = write("extra.json", JSON.stringify({ ...require("../../../../../stores/yespack/profile.json"), extra: true }))
    expect(() => loadStoreProfile(p)).toThrow(/extra"/)
  })
  it("lê os serviços do Melhor Envio, com lista vazia quando não informada", () => {
    const base = require("../../../../../stores/yespack/profile.json")
    const services = [{ id: 1, name: "PAC", carrier: "Correios" }]
    const read = (melhorEnvio: unknown) =>
      loadStoreProfile(write("me.json", JSON.stringify({ ...base, shipping: { melhorEnvio } }))).shipping?.melhorEnvio
        ?.services
    expect(read({ services })).toEqual(services)
    expect(read({})).toEqual([])
    expect(() => read({ services: [{ id: 0, name: "PAC", carrier: "Correios" }] })).toThrow(
      "shipping.melhorEnvio.services.0.id"
    )
  })
  it("lê o endereço de origem e os serviços da yespack", () => {
    const profile = loadStoreProfile(join(__dirname, "../../../../../stores/yespack/profile.json"))
    expect(profile.stockLocation.address).toEqual({
      address_1: "Rua Mariana Jaqueta Santos, 165",
      address_2: "Chácara dos Pinheiros",
      city: "Botucatu",
      province: "SP",
      postal_code: "18609370",
      country_code: "br",
    })
    expect(profile.shipping?.melhorEnvio?.services).toEqual([
      { id: 1, name: "PAC", carrier: "Correios" },
      { id: 2, name: "SEDEX", carrier: "Correios" },
      { id: 3, name: ".Package", carrier: "Jadlog" },
      { id: 4, name: ".Com", carrier: "Jadlog" },
    ])
  })
  it.each([
    ["postal_code", "03001-000"],
    ["postal_code", "0300100"],
    ["province", "sp"],
    ["country_code", "BR"],
    ["address_1", ""],
  ])("rejeita stockLocation.address.%s igual a %j", (field, value) => {
    const base = require("../../../../../stores/yespack/profile.json")
    const address = { ...base.stockLocation.address, [field]: value }
    const p = write("bad-address.json", JSON.stringify({ ...base, stockLocation: { ...base.stockLocation, address } }))
    expect(() => loadStoreProfile(p)).toThrow(`stockLocation.address.${field}`)
  })
  it("lê a marca dos e-mails da yespack e aceita o perfil sem ela", () => {
    const base = require("../../../../../stores/yespack/profile.json")
    expect(loadStoreProfile(write("email.json", JSON.stringify(base))).email).toEqual({
      brandName: "Yespack",
      footer: "Yespack · Botucatu/SP",
      logoFile: "email-logo.png",
      logoWidth: 139,
      logoHeight: 32,
    })
    const { email: _, ...without } = base
    expect(loadStoreProfile(write("no-email.json", JSON.stringify(without))).email).toBeUndefined()
  })
  it.each(["../email-logo.png", "img/logo.png", "logo.svg"])("rejeita email.logoFile igual a %j", (logoFile) => {
    const base = require("../../../../../stores/yespack/profile.json")
    const p = write("bad-logo.json", JSON.stringify({ ...base, email: { ...base.email, logoFile } }))
    expect(() => loadStoreProfile(p)).toThrow("email.logoFile")
  })
  it("lê a marca do Mercado Pago da yespack, com padrões sem o bloco", () => {
    const base = require("../../../../../stores/yespack/profile.json")
    expect(mercadoPagoBrand(loadStoreProfile(write("mp.json", JSON.stringify(base))))).toEqual({
      itemTitle: "Pedido Yespack",
      categoryId: "others",
      statementDescriptor: "YESPACK",
    })
    const { mercadoPago: _, ...without } = base
    expect(mercadoPagoBrand(loadStoreProfile(write("no-mp.json", JSON.stringify(without))))).toEqual({
      itemTitle: "Pedido Yespack Brasil",
      categoryId: "others",
    })
  })
  it.each([
    [{ statementDescriptor: "X".repeat(51) }, "statementDescriptor"],
    [{ categoryId: "Casa Nova" }, "categoryId"],
    [{ outro: 1 }, "outro"],
  ])("rejeita mercadoPago %j", (mercadoPago, field) => {
    const base = require("../../../../../stores/yespack/profile.json")
    const p = write("bad-mp.json", JSON.stringify({ ...base, mercadoPago }))
    expect(() => loadStoreProfile(p)).toThrow(field)
  })
  it("recusa a entrega de teste, que não existe mais", () => {
    const base = require("../../../../../stores/yespack/profile.json")
    const testShipping = { name: "[FICTÍCIO] Entrega", amount: 25, deliveryDays: 5 }
    const p = write("old-ship.json", JSON.stringify({ ...base, testShipping }))
    expect(() => loadStoreProfile(p)).toThrow(/testShipping"/)
  })
})

describe("assertProfileMatchesEnv", () => {
  it("aceita perfil e STORE_SLUG iguais", () => {
    expect(() => assertProfileMatchesEnv({ slug: "yespack" }, { storeSlug: "yespack" })).not.toThrow()
  })
  it("falha citando os dois valores", () => {
    const check = () => assertProfileMatchesEnv({ slug: "yespack" }, { storeSlug: "loja-uk" })
    expect(check).toThrow(StoreProfileError)
    expect(check).toThrow(/"yespack".*"loja-uk"/)
  })
})
