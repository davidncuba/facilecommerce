import { loadStoreProfile, StoreProfileError } from "../store-profile"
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
})
