import { spawnSync } from "node:child_process"
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { parseArgs } from "node:util"
import { loadStores } from "./load"
import { StoreDeploySchema, type StoreDeploy } from "./schema"

// Cria stores/<slug>/ e os segredos da loja:
//   bash infra/scripts/new-store <slug> --zone <zona> --api <host> --admin <host>
const USAGE =
  "uso: new-store <slug> --zone <zona> --api <host> --admin <host> [--storefront <host>] [--dry-run]"

// A primeira porta do compose, para o caso de stores/ estar vazia.
const FIRST_PORT = 9000
// O Redis tem os bancos 0 a 15.
const LAST_REDIS_DB = 15

const fromHere = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const TEMPLATES_DIR = fromHere("../templates")
const STORES_DIR = fromHere("../../../stores")
const INIT_SECRETS = fromHere("../../scripts/init-secrets.sh")

export interface Deps {
  storesDir: string
  initSecrets(slug: string): void
  log(line: string): void
}

function parse(argv: string[]) {
  const { positionals, values } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      zone: { type: "string" },
      api: { type: "string" },
      admin: { type: "string" },
      storefront: { type: "string" },
      "dry-run": { type: "boolean", default: false },
    },
  })
  const [slug, ...rest] = positionals
  const { zone, api, admin, storefront } = values
  if (!slug || rest.length || !zone || !api || !admin) throw new Error(USAGE)
  return { slug, zone, api, admin, storefront: storefront ?? null, dryRun: values["dry-run"] }
}

const hostsOf = (store: StoreDeploy) =>
  [store.domains.api, store.domains.admin, store.storefront.host].filter((host) => host !== null)

function buildDeploy(options: ReturnType<typeof parse>, existing: StoreDeploy[]): StoreDeploy {
  const { slug, zone, api, admin, storefront } = options
  const result = StoreDeploySchema.safeParse({
    slug,
    zone,
    domains: { api, admin },
    storefront: { host: storefront, origins: storefront ? [`https://${storefront}`] : [] },
    port: Math.max(FIRST_PORT - 1, ...existing.map((store) => store.port)) + 1,
    database: `fc_${slug}`,
    memLimit: "600m",
    nodeHeapMb: 400,
    features: { payments: null, shipping: null, email: false, files: "local" },
    email: null,
  })
  if (!result.success) {
    throw new Error(result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n"))
  }
  const store = result.data

  // O script da Cloudflare só escreve em subdomínios da zona, e não no www.
  const used = new Set(existing.flatMap(hostsOf))
  for (const host of hostsOf(store)) {
    if (!host.endsWith(`.${zone}`) || host === `www.${zone}`) {
      throw new Error(`${host}: precisa ser um subdomínio da zona ${zone} (e não o www)`)
    }
    if (used.has(host)) throw new Error(`${host}: endereço já em uso (cada um vale para um papel só)`)
    used.add(host)
  }
  return store
}

// Um banco do Redis por loja: as filas, o cache e as travas do Medusa têm nomes
// fixos, e no mesmo banco uma loja pegaria os da outra.
function nextRedisDb(storesDir: string, existing: StoreDeploy[]): number {
  const used = existing.map((store) => {
    const env = readFileSync(join(storesDir, store.slug, "host.env"), "utf8")
    return Number(/^REDIS_URL=redis:\/\/[^/\n]+\/(\d+)/m.exec(env)?.[1] ?? 0)
  })
  const next = Math.max(-1, ...used) + 1
  if (next > LAST_REDIS_DB) {
    throw new Error(`não há banco do Redis livre depois do ${LAST_REDIS_DB}: escolha um à mão no host.env`)
  }
  return next
}

function renderEnv(store: StoreDeploy, redisDb: number): string {
  const admin = `https://${store.domains.admin}`
  const site = store.storefront.host ? `https://${store.storefront.host}` : null
  const values: Record<string, string | null> = {
    SLUG: store.slug,
    REDIS_DB: String(redisDb),
    STORE_CORS: site ?? admin,
    ADMIN_CORS: admin,
    AUTH_CORS: [...new Set([site ?? admin, admin])].join(","),
    STORE_PUBLIC_URL: site,
  }
  return (
    readFileSync(join(TEMPLATES_DIR, "host.env"), "utf8")
      .split("\n")
      // Sem vitrine não há STORE_PUBLIC_URL: a linha sai inteira.
      .filter((line) => ![...line.matchAll(/\{\{(\w+)\}\}/g)].some(([, name]) => values[name] === null))
      .join("\n")
      .replace(/\{\{(\w+)\}\}/g, (_, name: string) => values[name] ?? "")
  )
}

function renderProfile(store: StoreDeploy): string {
  const profile = JSON.parse(readFileSync(join(TEMPLATES_DIR, "profile.json"), "utf8"))
  const name = store.slug[0].toUpperCase() + store.slug.slice(1)
  profile.slug = store.slug
  profile.storeName = name
  profile.salesChannel.name = `Loja ${name}`
  profile.publishableKeyTitle = `store-${store.slug}`
  return `${JSON.stringify(profile, null, 2)}\n`
}

function writeFiles(folder: string, files: Record<string, string>) {
  mkdirSync(folder)
  for (const [name, content] of Object.entries(files)) writeFileSync(join(folder, name), content)
}

// Confere a pasta nova junto das outras, numa cópia: se algo não passar, nada
// fica em stores/.
function validate(storesDir: string, slug: string, files: Record<string, string>) {
  const copy = mkdtempSync(join(tmpdir(), "nova-loja-"))
  try {
    cpSync(storesDir, copy, { recursive: true })
    writeFiles(join(copy, slug), files)
    loadStores(copy)
  } finally {
    rmSync(copy, { recursive: true, force: true })
  }
}

function nextSteps(store: StoreDeploy): string {
  const { slug, zone } = store
  return `
Próximos passos, nesta ordem (detalhes em docs/stores.md):
  1. Conferir stores/${slug}/ e trocar o que está marcado [FICTÍCIO]
  2. git add stores/${slug} && git commit (sem push ainda)
  3. (cd infra/cdk && npx cdk deploy FacileStore-${slug})
  4. pnpm --filter @facilecommerce/infra-cloudflare plan --zone ${zone}   (depois, apply)
  5. git push para o main (é o deploy)
  6. Criar o usuário do admin por convite, pelo SSM
  7. Conferir https://${store.domains.api}/health, a Store API e https://${store.domains.admin}/app`
}

export function newStore(argv: string[], { storesDir, initSecrets, log }: Deps) {
  const options = parse(argv)
  const { slug } = options
  if (existsSync(join(storesDir, slug))) throw new Error(`a loja ${slug} já existe em stores/${slug}`)

  const existing = loadStores(storesDir)
  const store = buildDeploy(options, existing)
  const files = {
    "deploy.json": `${JSON.stringify(store, null, 2)}\n`,
    "host.env": renderEnv(store, nextRedisDb(storesDir, existing)),
    "profile.json": renderProfile(store),
  }
  validate(storesDir, slug, files)

  if (options.dryRun) {
    log("Simulação: nada foi gravado nem criado na AWS.")
    for (const [name, content] of Object.entries(files)) log(`\n--- stores/${slug}/${name}\n${content}`)
    return
  }

  writeFiles(join(storesDir, slug), files)
  log(`gravado em stores/${slug}/: ${Object.keys(files).join(", ")}`)
  try {
    initSecrets(slug)
  } catch (error) {
    throw new Error(
      `${(error as Error).message}\nOs arquivos ficaram em stores/${slug}/. Para criar os segredos, rode: ` +
        `AWS_PROFILE=facilecommerce bash infra/scripts/init-secrets.sh ${slug}`
    )
  }
  log(nextSteps(store))
}

function initSecretsScript(slug: string) {
  const { status } = spawnSync("bash", [INIT_SECRETS, slug], { stdio: "inherit" })
  if (status !== 0) throw new Error("o init-secrets.sh falhou")
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    newStore(process.argv.slice(2), {
      storesDir: STORES_DIR,
      initSecrets: initSecretsScript,
      log: (line) => console.log(line),
    })
  } catch (error) {
    console.error(`new-store: ERRO: ${(error as Error).message}`)
    process.exit(1)
  }
}
