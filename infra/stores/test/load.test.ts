import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { loadStores, storesInZone } from "../src/index"

const realStores = fileURLToPath(new URL("../../../stores", import.meta.url))

function deploy(slug: string, port: number, extra: Record<string, unknown> = {}) {
  return {
    slug,
    zone: "exemplo.com.br",
    domains: { api: `api.${slug}.exemplo.com.br`, admin: `admin.${slug}.exemplo.com.br` },
    storefront: { host: `${slug}.exemplo.com.br`, origins: [`https://${slug}.exemplo.com.br`] },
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

function addStore(folder: string, data: unknown, files = ["profile.json", "host.env"]) {
  mkdirSync(join(dir, folder))
  writeFileSync(join(dir, folder, "deploy.json"), JSON.stringify(data))
  for (const file of files) writeFileSync(join(dir, folder, file), file === "profile.json" ? "{}" : "")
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
    ["domains.api", { domains: { api: "api.alfa.exemplo.com.br", admin: "a.exemplo.com.br" } }],
    ["domains.admin", { domains: { api: "b.exemplo.com.br", admin: "admin.alfa.exemplo.com.br" } }],
    ["storefront.host", { storefront: { host: "alfa.exemplo.com.br", origins: [] } }],
  ])("recusa %s repetido", (field, override) => {
    addStore("alfa", deploy("alfa", 9001))
    addStore("beta", deploy("beta", 9002, override))

    // O banco repetido já cai na regra fc_<slug>.
    const expected = field === "database" ? /beta.*database/s : new RegExp(`${field}.*alfa.*beta`, "s")
    expect(() => loadStores(dir)).toThrow(expected)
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
    addStore("beta", deploy("beta", 9002, { zone: "outra.co.uk" }))

    expect(storesInZone(loadStores(dir), "outra.co.uk").map((s) => s.slug)).toEqual(["beta"])
  })
})
