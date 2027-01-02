import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { loadStores, storesInZone } from "../src/index"

const realStores = fileURLToPath(new URL("../../../stores", import.meta.url))

function deploy(slug: string, port: number, extra: Record<string, unknown> = {}, zone = "exemplo.com.br") {
  return {
    slug,
    zone,
    domains: { api: `api-${slug}.${zone}`, admin: `admin-${slug}.${zone}` },
    storefront: { host: `${slug}.${zone}`, origins: [`https://${slug}.${zone}`] },
    port,
    database: `fc_${slug}`,
    memLimit: "700m",
    nodeHeapMb: 512,
    features: { payments: null, shipping: null, email: false, files: "local" },
    email: null,
    ...extra,
  }
}

const email = {
  domain: "exemplo.com.br",
  from: "pedidos@exemplo.com.br",
  ownerTo: "contato@exemplo.com.br",
}
const withEmail = { payments: null, shipping: null, email: true, files: "s3" }

let dir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "lojas-"))
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

function addStore(folder: string, data: unknown, files = ["profile.json", "host.env"], hostEnv = "") {
  mkdirSync(join(dir, folder))
  writeFileSync(join(dir, folder, "deploy.json"), JSON.stringify(data))
  for (const file of files) writeFileSync(join(dir, folder, file), file === "profile.json" ? "{}" : hostEnv)
}

describe("loadStores", () => {
  it("carrega a pasta real com a Yespack", () => {
    const yespack = loadStores(realStores).find((store) => store.slug === "yespack")

    expect(yespack).toMatchObject({
      port: 9000,
      database: "fc_yespack",
      features: { payments: "mercadopago", shipping: "melhorenvio", email: true, files: "s3" },
    })
  })

  it("ordena por slug e ignora pastas com _ e arquivos soltos", () => {
    addStore("zeta", deploy("zeta", 9002))
    addStore("alfa", deploy("alfa", 9001, { features: withEmail, email }))
    addStore("_modelo", { qualquer: "coisa" }, [])
    writeFileSync(join(dir, "README.md"), "")

    expect(loadStores(dir).map((store) => store.slug)).toEqual(["alfa", "zeta"])
  })

  it("aceita loja sem vitrine", () => {
    addStore("alfa", deploy("alfa", 9001, { storefront: { host: null, origins: [] } }))
    addStore("beta", deploy("beta", 9002, { storefront: { host: null, origins: [] } }))

    expect(loadStores(dir)).toHaveLength(2)
  })

  it.each([
    ["port", { port: 9001 }],
    ["database", { database: "fc_alfa" }],
    ["domains.api", { domains: { api: "api-alfa.exemplo.com.br", admin: "a.exemplo.com.br" } }],
    ["domains.admin", { domains: { api: "b.exemplo.com.br", admin: "admin-alfa.exemplo.com.br" } }],
    ["storefront.host", { storefront: { host: "alfa.exemplo.com.br", origins: [] } }],
  ])("recusa %s repetido", (field, override) => {
    addStore("alfa", deploy("alfa", 9001))
    addStore("beta", deploy("beta", 9002, override))

    // O banco repetido já cai na regra fc_<slug>.
    const expected = field === "database" ? /beta.*database/s : new RegExp(`${field}.*alfa.*beta`, "s")
    expect(() => loadStores(dir)).toThrow(expected)
  })

  // Um conjunto só de endereços: o papel não importa.
  it("recusa o admin de uma loja como vitrine de outra", () => {
    addStore("alfa", deploy("alfa", 9001))
    addStore("beta", deploy("beta", 9002, { storefront: { host: "admin-alfa.exemplo.com.br", origins: [] } }))

    expect(() => loadStores(dir)).toThrow(/beta\/deploy\.json: storefront\.host.*alfa \(domains\.admin\) e beta/s)
  })

  it("recusa a api igual ao admin na mesma loja", () => {
    addStore("alfa", deploy("alfa", 9001, { domains: { api: "a.exemplo.com.br", admin: "a.exemplo.com.br" } }))

    expect(() => loadStores(dir)).toThrow(/domains\.admin.*mesma loja.*domains\.api/s)
  })

  it.each([
    ["api em dois níveis", { domains: { api: "api.teste.exemplo.com.br", admin: "admin-alfa.exemplo.com.br" } }, /domains\.api.*um nível/s],
    ["admin em dois níveis", { domains: { api: "api-alfa.exemplo.com.br", admin: "a.b.exemplo.com.br" } }, /domains\.admin.*um nível/s],
    ["vitrine em dois níveis", { storefront: { host: "loja.alfa.exemplo.com.br", origins: [] } }, /storefront\.host.*um nível/s],
    ["host fora da zona", { storefront: { host: "alfa.outra.com.br", origins: [] } }, /storefront\.host.*exemplo\.com\.br/s],
    ["zona como host", { domains: { api: "exemplo.com.br", admin: "admin-alfa.exemplo.com.br" } }, /domains\.api/],
    ["sufixo sem ponto", { domains: { api: "apiexemplo.com.br", admin: "admin-alfa.exemplo.com.br" } }, /domains\.api/],
  ])("recusa %s (o certificado da Cloudflare cobre um nível)", (_name, override, expected) => {
    addStore("alfa", deploy("alfa", 9001, override))

    expect(() => loadStores(dir)).toThrow(expected)
  })

  it("recusa duas lojas no mesmo banco do Redis, contando sem número como 0", () => {
    addStore("alfa", deploy("alfa", 9001), undefined, "REDIS_URL=redis://redis:6379\n")
    addStore("beta", deploy("beta", 9002), undefined, "REDIS_URL=redis://redis:6379/0\n")

    expect(() => loadStores(dir)).toThrow(/beta\/host\.env: REDIS_URL: banco 0.*alfa e beta/s)
  })

  it("aceita lojas em bancos diferentes do Redis e recusa banco acima de 15", () => {
    addStore("alfa", deploy("alfa", 9001), undefined, "REDIS_URL=redis://redis:6379/0\n")
    addStore("beta", deploy("beta", 9002), undefined, "# x\nREDIS_URL=redis://redis:6379/3\n")
    expect(loadStores(dir)).toHaveLength(2)

    writeFileSync(join(dir, "beta", "host.env"), "REDIS_URL=redis://redis:6379/16\n")
    expect(() => loadStores(dir)).toThrow(/beta\/host\.env: REDIS_URL.*0 a 15/s)
  })

  it.each([
    ["slug com hífen", "te-ste", deploy("te-ste", 9001), /te-ste\/deploy\.json.*slug/s],
    ["slug longo demais", "a".repeat(21), deploy("a".repeat(21), 9001), /slug/],
    ["e-mail ligado sem email", "alfa", deploy("alfa", 9001, { features: withEmail }), /email/],
    ["email com e-mail desligado", "alfa", deploy("alfa", 9001, { email }), /email/],
    ["porta baixa", "alfa", deploy("alfa", 80), /port/],
    ["memLimit sem m", "alfa", deploy("alfa", 9001, { memLimit: "1g" }), /memLimit/],
    ["campo desconhecido", "alfa", deploy("alfa", 9001, { porta: 1 }), /porta/],
    ["origem com caminho", "alfa", deploy("alfa", 9001, { storefront: { host: null, origins: ["https://a.com/x"] } }), /storefront\.origins\.0/],
    ["slug diferente da pasta", "alfa", deploy("beta", 9001), /alfa\/deploy\.json.*slug.*pasta/s],
  ])("recusa %s", (_name, folder, data, expected) => {
    addStore(folder, data)

    expect(() => loadStores(dir)).toThrow(expected)
  })

  it.each(["profile.json", "host.env"])("exige o arquivo %s", (missing) => {
    addStore("alfa", deploy("alfa", 9001), ["profile.json", "host.env"].filter((f) => f !== missing))

    expect(() => loadStores(dir)).toThrow(missing)
  })

  it("exige o logo do e-mail ao lado do profile.json", () => {
    addStore("alfa", deploy("alfa", 9001))
    writeFileSync(join(dir, "alfa", "profile.json"), JSON.stringify({ email: { logoFile: "logo.png" } }))

    expect(() => loadStores(dir)).toThrow(/alfa\/profile\.json.*logo\.png/s)

    writeFileSync(join(dir, "alfa", "logo.png"), "")
    expect(loadStores(dir)).toHaveLength(1)
  })

  it("cita o profile.json quando o JSON dele é inválido", () => {
    addStore("alfa", deploy("alfa", 9001))
    writeFileSync(join(dir, "alfa", "profile.json"), "{")

    expect(() => loadStores(dir)).toThrow(/alfa\/profile\.json.*JSON/s)
  })

  it("cita o arquivo quando o JSON é inválido", () => {
    mkdirSync(join(dir, "alfa"))
    writeFileSync(join(dir, "alfa", "deploy.json"), "{")

    expect(() => loadStores(dir)).toThrow(/alfa\/deploy\.json.*JSON/s)
  })
})

describe("storesInZone", () => {
  it("filtra pela zona", () => {
    addStore("alfa", deploy("alfa", 9001))
    addStore("beta", deploy("beta", 9002, {}, "outra.co.uk"))

    expect(storesInZone(loadStores(dir), "outra.co.uk").map((s) => s.slug)).toEqual(["beta"])
  })
})
