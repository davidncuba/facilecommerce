import {
  assertProfileMatchesEnv,
  loadStoreProfile,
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
  it("aceita o perfil sem testShipping", () => {
    const { testShipping: _, ...without } = require("../../../../../stores/yespack/profile.json")
    expect(loadStoreProfile(write("no-ship.json", JSON.stringify(without))).testShipping).toBeUndefined()
  })
  it("lê a entrega de teste da yespack", () => {
    const base = require("../../../../../stores/yespack/profile.json")
    expect(loadStoreProfile(write("ship.json", JSON.stringify(base))).testShipping).toEqual({
      name: "Entrega de teste [FICTÍCIO]",
      amount: 25,
      deliveryDays: 5,
    })
  })
  it.each([
    ["amount", 0],
    ["amount", -1],
    ["deliveryDays", 0],
    ["deliveryDays", 1.5],
  ])("rejeita testShipping.%s igual a %s", (field, value) => {
    const base = require("../../../../../stores/yespack/profile.json")
    const testShipping = { name: "[FICTÍCIO] Entrega", amount: 25, deliveryDays: 5, [field]: value }
    const p = write("bad-ship.json", JSON.stringify({ ...base, testShipping }))
    expect(() => loadStoreProfile(p)).toThrow(`testShipping.${field}`)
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
