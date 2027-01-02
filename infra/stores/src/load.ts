import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { z } from "zod"
import { StoreDeploySchema, type StoreDeploy } from "./schema"

const REQUIRED_FILES = ["profile.json", "host.env"]

// Duas lojas na mesma EC2 não podem disputar nenhum destes valores.
const UNIQUE_FIELDS: [string, (store: StoreDeploy) => string | number][] = [
  ["port", (s) => s.port],
  ["database", (s) => s.database],
]

// Os endereços são um conjunto só: o Caddy e o DNS não sabem de papéis, então
// a api de uma loja não pode ser o admin de outra (nem o da mesma).
const HOST_FIELDS: [string, (store: StoreDeploy) => string | null][] = [
  ["domains.api", (s) => s.domains.api],
  ["domains.admin", (s) => s.domains.admin],
  ["storefront.host", (s) => s.storefront.host],
]

// O Redis tem os bancos 0 a 15.
export const LAST_REDIS_DB = 15

/**
 * O banco do Redis do REDIS_URL de um host.env: o /N do fim, 0 sem ele.
 * null quando o arquivo não tem REDIS_URL.
 */
export function redisDbOf(hostEnv: string): number | null {
  const line = /^\s*REDIS_URL=(.*)$/m.exec(hostEnv)
  if (!line) return null
  const value = line[1].trim().replace(/^["']|["']$/g, "")
  const path = value.replace(/^rediss?:\/\/[^/]*/, "")
  const db = /^\/(\d+)\/?$/.exec(path)
  return db ? Number(db[1]) : 0
}

function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, "utf8"))
  } catch (error) {
    throw new Error(`${file}: não consegui ler o JSON (${(error as Error).message})`)
  }
}

// O backend lê o logo ao lado do profile.json; sem ele o e-mail sai quebrado.
function checkEmailLogo(storesDir: string, folder: string) {
  const file = join(storesDir, folder, "profile.json")
  const profile = readJson(file) as { email?: { logoFile?: unknown } } | null
  const logoFile = profile?.email?.logoFile
  if (typeof logoFile === "string" && !existsSync(join(storesDir, folder, logoFile))) {
    throw new Error(`${file}: email.logoFile: falta o arquivo ${join(storesDir, folder, logoFile)}`)
  }
}

function readStore(storesDir: string, folder: string): StoreDeploy {
  const file = join(storesDir, folder, "deploy.json")
  const json = readJson(file)

  const result = StoreDeploySchema.safeParse(json, { error: z.locales.pt().localeError })
  if (!result.success) {
    const issues = result.error.issues.map(
      (issue) => `${file}: ${issue.path.join(".") || "(raiz)"}: ${issue.message}`
    )
    throw new Error(issues.join("\n"))
  }

  const store = result.data
  if (store.slug !== folder) {
    throw new Error(`${file}: slug: "${store.slug}" é diferente do nome da pasta "${folder}"`)
  }
  for (const name of REQUIRED_FILES) {
    const required = join(storesDir, folder, name)
    if (!existsSync(required)) throw new Error(`${file}: falta o arquivo ${required}`)
  }
  checkEmailLogo(storesDir, folder)
  return store
}

export function loadStores(storesDir: string): StoreDeploy[] {
  const stores = readdirSync(storesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("_"))
    .filter((entry) => existsSync(join(storesDir, entry.name, "deploy.json")))
    .map((entry) => entry.name)
    .sort()
    .map((folder) => readStore(storesDir, folder))

  for (const [field, valueOf] of UNIQUE_FIELDS) {
    const seen = new Map<string | number, string>()
    for (const store of stores) {
      const value = valueOf(store)
      const other = seen.get(value)
      if (other) {
        const file = join(storesDir, store.slug, "deploy.json")
        throw new Error(`${file}: ${field}: "${value}" repetido entre as lojas ${other} e ${store.slug}`)
      }
      seen.set(value, store.slug)
    }
  }

  const hosts = new Map<string, { slug: string; field: string }>()
  for (const store of stores) {
    for (const [field, valueOf] of HOST_FIELDS) {
      const host = valueOf(store)
      if (host === null) continue
      const other = hosts.get(host)
      if (other) {
        const file = join(storesDir, store.slug, "deploy.json")
        const where =
          other.slug === store.slug
            ? `repetido na mesma loja (já é ${other.field})`
            : `repetido entre as lojas ${other.slug} (${other.field}) e ${store.slug}`
        throw new Error(`${file}: ${field}: "${host}" ${where}`)
      }
      hosts.set(host, { slug: store.slug, field })
    }
  }

  // Filas, cache e travas do Medusa têm nomes fixos: no mesmo banco do Redis,
  // uma loja pegaria os da outra.
  const redisDbs = new Map<number, string>()
  for (const store of stores) {
    const file = join(storesDir, store.slug, "host.env")
    const db = redisDbOf(readFileSync(file, "utf8"))
    if (db === null) continue
    if (db > LAST_REDIS_DB) throw new Error(`${file}: REDIS_URL: o Redis só tem os bancos 0 a ${LAST_REDIS_DB}`)
    const other = redisDbs.get(db)
    if (other) {
      throw new Error(`${file}: REDIS_URL: banco ${db} do Redis repetido entre as lojas ${other} e ${store.slug}`)
    }
    redisDbs.set(db, store.slug)
  }

  return stores
}

export function storesInZone(stores: StoreDeploy[], zone: string): StoreDeploy[] {
  return stores.filter((store) => store.zone === zone)
}
