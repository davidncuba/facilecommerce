import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { loadStores, renderHostEnv, StoreDeploySchema } from "../src/index"
import { newStore } from "../src/new-store"

const realStores = fileURLToPath(new URL("../../../stores", import.meta.url))

const hosts = [
  "--zone", "yespack.com.br",
  "--api", "teste-api.yespack.com.br",
  "--admin", "teste-admin.yespack.com.br",
]

let dir: string
let stores: string
const initSecrets = vi.fn()
let out: string[]

const run = (args: string[]) =>
  newStore(args, { storesDir: stores, initSecrets, log: (line) => out.push(line) })

const read = (slug: string, file: string) => readFileSync(join(stores, slug, file), "utf8")
const json = (slug: string, file: string) => JSON.parse(read(slug, file))
const env = (slug: string) =>
  Object.fromEntries(
    read(slug, "host.env")
      .split("\n")
      .filter((line) => line && !line.startsWith("#"))
      .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)])
  )

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "nova-loja-"))
  stores = join(dir, "stores")
  cpSync(join(realStores, "yespack"), join(stores, "yespack"), { recursive: true })
  initSecrets.mockReset()
  out = []
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe("new-store", () => {
  it("grava os três arquivos, com a próxima porta e o banco do slug", () => {
    run(["teste", ...hosts])

    expect(readdirSync(join(stores, "teste")).sort()).toEqual(["deploy.json", "host.env", "profile.json"])
    expect(json("teste", "deploy.json")).toEqual({
      slug: "teste",
      zone: "yespack.com.br",
      domains: { api: "teste-api.yespack.com.br", admin: "teste-admin.yespack.com.br" },
      storefront: { host: null, origins: [] },
      port: 9001,
      database: "fc_teste",
      memLimit: "600m",
      nodeHeapMb: 400,
      features: { payments: null, shipping: null, email: false, files: "local" },
      email: null,
    })
    expect(loadStores(stores).map((store) => store.slug)).toEqual(["teste", "yespack"])
    expect(initSecrets).toHaveBeenCalledExactlyOnceWith("teste")
    expect(out.join("\n")).toContain("docs/stores.md")
    expect(out.join("\n")).toContain("cdk deploy FacileStore-teste")
  })

  it("usa a maior porta mais um", () => {
    run(["teste", ...hosts])
    run(["outra", "--zone", "yespack.com.br", "--api", "o-api.yespack.com.br", "--admin", "o-admin.yespack.com.br"])

    expect(json("outra", "deploy.json").port).toBe(9002)
  })

  // As filas e o cache do Medusa têm nomes fixos: no mesmo banco do Redis, uma
  // loja consumiria os eventos e leria o cache da outra.
  it("dá a cada loja um banco do Redis próprio", () => {
    run(["teste", ...hosts])
    run(["outra", "--zone", "yespack.com.br", "--api", "o-api.yespack.com.br", "--admin", "o-admin.yespack.com.br"])

    expect(env("teste").REDIS_URL).toBe("redis://redis:6379/1")
    expect(env("outra").REDIS_URL).toBe("redis://redis:6379/2")
  })

  it("reaproveita o menor banco do Redis livre", () => {
    run(["teste", ...hosts])
    run(["outra", "--zone", "yespack.com.br", "--api", "o-api.yespack.com.br", "--admin", "o-admin.yespack.com.br"])
    rmSync(join(stores, "teste"), { recursive: true })
    run(["nova", "--zone", "yespack.com.br", "--api", "n-api.yespack.com.br", "--admin", "n-admin.yespack.com.br"])

    expect(env("nova").REDIS_URL).toBe("redis://redis:6379/1")
  })

  it("para quando os bancos do Redis acabam, sem mandar editar arquivo", () => {
    // A Yespack usa o 0; estas ficam com o 1 ao 15.
    for (let i = 1; i <= 15; i++) {
      run([`loja${i}`, "--zone", "yespack.com.br", "--api", `a${i}.yespack.com.br`, "--admin", `b${i}.yespack.com.br`])
    }
    const before = readdirSync(stores).sort()

    expect(() => run(["teste", ...hosts])).toThrow(/não há banco do Redis livre/)
    expect(() => run(["teste", ...hosts])).not.toThrow(/host\.env/)
    expect(readdirSync(stores).sort()).toEqual(before)
  })

  it("preenche o perfil neutro", () => {
    run(["teste", ...hosts])
    const profile = json("teste", "profile.json")

    expect(profile).toMatchObject({
      slug: "teste",
      storeName: "Teste",
      publishableKeyTitle: "store-teste",
      salesChannel: { name: "Loja Teste" },
      features: { wholesale: false },
    })
    expect(profile.email).toBeUndefined()
    expect(profile.shipping).toBeUndefined()
    expect(read("teste", "profile.json")).toContain("[FICTÍCIO]")
    expect(read("teste", "profile.json")).not.toMatch(/yespack/i)
  })

  it("sem vitrine, o CORS é do admin e não há STORE_PUBLIC_URL", () => {
    run(["teste", ...hosts])
    const admin = "https://teste-admin.yespack.com.br"

    expect(env("teste")).toMatchObject({
      STORE_CORS: admin,
      ADMIN_CORS: admin,
      AUTH_CORS: admin,
      MEDUSA_WORKER_MODE: "shared",
      S3_REGION: "us-east-1",
      MEDUSA_DISABLE_TELEMETRY: "true",
    })
    expect(env("teste").STORE_PUBLIC_URL).toBeUndefined()
  })

  it("com vitrine, o CORS leva os dois endereços", () => {
    run(["teste", ...hosts, "--storefront", "teste.yespack.com.br"])
    const site = "https://teste.yespack.com.br"
    const admin = "https://teste-admin.yespack.com.br"

    expect(env("teste")).toMatchObject({
      STORE_CORS: site,
      ADMIN_CORS: admin,
      AUTH_CORS: `${site},${admin}`,
      STORE_PUBLIC_URL: site,
    })
    expect(json("teste", "deploy.json").storefront).toEqual({ host: "teste.yespack.com.br", origins: [site] })
  })

  // O backend e o gerador são quem vai ler estes arquivos no deploy.
  it.each([
    ["sem vitrine", []],
    ["com vitrine", ["--storefront", "teste.yespack.com.br"]],
  ])("o backend aceita a loja nova em produção, %s", async (_, extra) => {
    // Caminho em variável: o tsc deste pacote não confere o backend.
    const backend = fileURLToPath(new URL("../../../apps/backend/src/lib", import.meta.url))
    const { validateEnv } = await import(/* @vite-ignore */ `${backend}/config/env`)
    const { loadStoreProfile } = await import(/* @vite-ignore */ `${backend}/store-profile`)
    run(["teste", ...hosts, ...extra])
    const [store] = loadStores(stores).filter((s) => s.slug === "teste")
    const lines = renderHostEnv(store, read("teste", "host.env"))
    const vars = Object.fromEntries(
      lines
        .split("\n")
        .filter((line) => line && !line.startsWith("#"))
        .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)])
    )

    expect(() =>
      validateEnv({
        ...vars,
        NODE_ENV: "production",
        DATABASE_URL: "postgres://u:p@host:5432/fc_teste",
        JWT_SECRET: "a".repeat(64),
        COOKIE_SECRET: "b".repeat(64),
        STORE_SERVER_SECRET: "c".repeat(64),
      })
    ).not.toThrow()
    expect(loadStoreProfile(join(stores, "teste", "profile.json")).slug).toBe("teste")
  })

  it("--dry-run mostra os arquivos, não grava e não cria segredos", () => {
    run(["teste", ...hosts, "--dry-run"])

    expect(existsSync(join(stores, "teste"))).toBe(false)
    expect(readdirSync(stores)).toEqual(["yespack"])
    expect(initSecrets).not.toHaveBeenCalled()
    const text = out.join("\n")
    for (const part of ["deploy.json", "host.env", "profile.json", '"port": 9001', "ADMIN_CORS="]) {
      expect(text).toContain(part)
    }
  })

  it.each([
    ["slug que já existe", ["yespack", ...hosts], /já existe/],
    ["slug inválido", ["Teste", ...hosts], /slug/],
    ["slug reservado", ["edge", ...hosts], /reservado/],
    ["sem --api", ["teste", "--zone", "yespack.com.br", "--admin", "a.yespack.com.br"], /uso:/],
    ["opção desconhecida", ["teste", ...hosts, "--porta", "1"], /porta/],
    ["host fora da zona", ["teste", ...hosts, "--storefront", "loja.outra.com"], /zona/],
    ["vitrine no domínio raiz", ["teste", ...hosts, "--storefront", "yespack.com.br"], /zona/],
    ["host de outra loja", ["teste", "--zone", "yespack.com.br", "--api", "admin.yespack.com.br", "--admin", "a.yespack.com.br"], /em uso/],
    ["api em dois níveis", ["teste", "--zone", "yespack.com.br", "--api", "api.teste.yespack.com.br", "--admin", "a.yespack.com.br"], /um nível/],
    ["vitrine no www", ["teste", ...hosts, "--storefront", "www.yespack.com.br"], /www/],
    ["api igual ao admin", ["teste", "--zone", "yespack.com.br", "--api", "a.yespack.com.br", "--admin", "a.yespack.com.br"], /em uso/],
  ])("recusa %s sem gravar nada", (_, args, message) => {
    expect(() => run(args)).toThrow(message)
    expect(readdirSync(stores)).toEqual(["yespack"])
    expect(initSecrets).not.toHaveBeenCalled()
  })

  it("se o init-secrets falhar, diz como repetir", () => {
    initSecrets.mockImplementation(() => {
      throw new Error("sem credencial")
    })

    expect(() => run(["teste", ...hosts])).toThrow(/bash infra\/scripts\/init-secrets\.sh teste/)
    expect(existsSync(join(stores, "teste", "deploy.json"))).toBe(true)
  })
})

describe("slugs reservados", () => {
  it.each(["cloudflare", "edge", "dns", "config", "db", "host"])("o schema recusa %s", (slug) => {
    const result = StoreDeploySchema.safeParse({
      ...JSON.parse(readFileSync(join(realStores, "yespack", "deploy.json"), "utf8")),
      slug,
      database: `fc_${slug}`,
    })

    expect(result.success).toBe(false)
    expect(result.error?.issues[0].message).toMatch(/reservado/)
  })
})
