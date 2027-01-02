import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { loadStores } from "./load"
import { legacyNames } from "./names"
import type { StoreDeploy } from "./schema"

// Caddy e Redis são do servidor, não de uma loja: ficam no grupo de logs de
// antes, o da Yespack.
const HOST_LOG_GROUP = "/facilecommerce/yespack"

// Valores que saem do deploy.json; repetidos no host.env, um deles venceria calado.
const GENERATED_ENV = ["STORE_SLUG", "STORE_PROFILE_PATH", "STORE_FEATURES", "NODE_OPTIONS"]

/** No formato de STORE_FEATURES: só o que a loja usa, na ordem do backend. */
export function storeFeatures(store: StoreDeploy): string {
  const { payments, shipping, email, files } = store.features
  return [
    payments ? "payments" : null,
    shipping ? "shipping" : null,
    email ? "email" : null,
    files === "s3" ? "files" : null,
  ]
    .filter(Boolean)
    .join(",")
}

function backendService(store: StoreDeploy): string {
  const { slug } = store
  const { logGroup } = legacyNames(store)
  return `
  backend-${slug}:
    image: \${IMAGE:?IMAGE não definida}
    restart: unless-stopped
    # O CMD é \`npx\`, que como PID 1 não repassa bem os sinais.
    init: true
    mem_limit: ${store.memLimit}
    env_file:
      - path: \${FACILE_ETC:-/etc/facilecommerce}/${slug}.env
        format: raw
    environment:
      NODE_OPTIONS: "--max-old-space-size=${store.nodeHeapMb}"
    ports:
      - "127.0.0.1:${store.port}:9000"
    depends_on:
      - redis
    logging:
      <<: *logging
      options:
        <<: *logging-options
${logGroup === HOST_LOG_GROUP ? "" : `        awslogs-group: ${logGroup}\n`}        awslogs-stream: backend-${slug}
`
}

export function renderCompose(stores: StoreDeploy[]): string {
  return `# Servidor de homologação (EC2 arm64). Precisa do Docker Compose 2.30 ou mais
# novo (env_file com format: raw, que não interpreta os valores).
# A imagem do backend vem de IMAGE, que o deploy.sh grava no .env desta pasta.
name: facilecommerce

x-logging: &logging
  driver: awslogs
  options: &logging-options
    awslogs-region: us-east-1
    awslogs-group: ${HOST_LOG_GROUP}

services:
  caddy:
    image: caddy:2.11.9-alpine
    restart: unless-stopped
    # A porta 80 só redireciona.
    ports:
      - "80:80"
      - "443:443"
    env_file:
      - path: \${FACILE_ETC:-/etc/facilecommerce}/caddy.env
        format: raw
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - \${FACILE_ETC:-/etc/facilecommerce}/edge:/etc/facilecommerce/edge:ro
    logging:
      <<: *logging
      options:
        <<: *logging-options
        awslogs-stream: caddy

  redis:
    image: redis:7-alpine
    restart: unless-stopped
    command: ["redis-server", "--maxmemory", "128mb", "--maxmemory-policy", "noeviction"]
    logging:
      <<: *logging
      options:
        <<: *logging-options
        awslogs-stream: redis
${stores.map(backendService).join("")}`
}

/** Snippet do certificado da zona. A zona antiga fica na raiz de edge/. */
function tlsSnippet(edgeDir: string): string {
  return edgeDir ? `origin_tls_${edgeDir.replaceAll(".", "_")}` : "origin_tls"
}

function tlsBlock(edgeDir: string): string {
  const dir = edgeDir ? `/etc/facilecommerce/edge/${edgeDir}` : "/etc/facilecommerce/edge"
  return `(${tlsSnippet(edgeDir)}) {
\ttls ${dir}/origin.pem ${dir}/origin-key.pem
}
`
}

function backendSnippet(store: StoreDeploy): string {
  return `
(backend_${store.slug}) {
\trequest_header -x-facile-origin-auth
\treverse_proxy backend-${store.slug}:9000 {
\t\t# Sobrescreve, nunca acrescenta: o backend confia no primeiro IP.
\t\theader_up X-Forwarded-For {http.request.header.CF-Connecting-IP}
\t}
}
`
}

function siteBlocks(store: StoreDeploy): string {
  const tls = tlsSnippet(legacyNames(store).edgeDir)
  return `
# Aberto: Store API, webhooks e /health. O admin não é alcançável por aqui.
${store.domains.api} {
\timport ${tls}
\troute {
\t\timport origin_guard
\t\t@admin path /app /app/* /admin /admin/* /auth/user /auth/user/*
\t\trespond @admin 404
\t\timport backend_${store.slug}
\t}
}

# Atrás do Cloudflare Access: só o admin.
${store.domains.admin} {
\timport ${tls}
\troute {
\t\timport origin_guard
\t\t@not_admin not path /app /app/* /admin /admin/* /auth /auth/*
\t\trespond @not_admin 404
\t\timport backend_${store.slug}
\t}
}
`
}

export function renderCaddyfile(stores: StoreDeploy[]): string {
  const edgeDirs = [...new Set(stores.map((store) => legacyNames(store).edgeDir))].sort()
  const hosts = stores.flatMap((store) => [store.domains.api, store.domains.admin])
  return `# Proxy do servidor. Só a Cloudflare chega aqui, e toda requisição traz o
# cabeçalho secreto x-facile-origin-auth.
{
\tadmin off
\t# Certificado de origem da Cloudflare, sem ACME.
\tauto_https disable_certs
\tservers {
\t\tprotocols h1 h2
\t}
\t# O log de erro leva os cabeçalhos da requisição: os segredos saem.
\tlog default {
\t\tformat filter {
\t\t\twrap json
\t\t\tfields {
\t\t\t\trequest>headers>X-Facile-Origin-Auth delete
\t\t\t\trequest>headers>X-Facile-Store-Secret delete
\t\t\t\trequest>headers>Cf-Access-Jwt-Assertion delete
\t\t\t}
\t\t}
\t}
}

${edgeDirs.map(tlsBlock).join("\n")}
(origin_guard) {
\t@without_secret not header x-facile-origin-auth {env.ORIGIN_AUTH_SECRET}
\trespond @without_secret "Forbidden" 403
\t# Sem ORIGIN_AUTH_SECRET, um cabeçalho vazio casaria com a regra acima.
\t@empty_secret header x-facile-origin-auth ""
\trespond @empty_secret "Forbidden" 403
}
${stores.map(backendSnippet).join("")}${stores.map(siteBlocks).join("")}
# Qualquer outro host.
https:// {
\timport ${tlsSnippet(edgeDirs[0] ?? "")}
\tabort
}

# A porta 80 só redireciona os hosts conhecidos.
${hosts.map((host) => `http://${host}`).join(", ")} {
\tredir https://{host}{uri} 308
}

http:// {
\tabort
}
`
}

/** Colunas, nesta ordem: slug, porta, banco, prefixo do SSM, segredo do banco,
 * features, pasta da borda e os parâmetros do certificado de origem. */
export function renderStoresTsv(stores: StoreDeploy[]): string {
  return stores
    .map((store) => {
      const names = legacyNames(store)
      return [
        store.slug,
        String(store.port),
        store.database,
        `/facilecommerce/${store.slug}/`,
        `facilecommerce/db/${store.slug}`,
        storeFeatures(store),
        names.edgeDir,
        names.originCertParameter,
        names.originKeyParameter,
      ].join("\t")
    })
    .map((line) => `${line}\n`)
    .join("")
}

/** host.env da loja mais o que vem do deploy.json. STORE_FEATURES vai sempre,
 * mesmo vazia: ausente, o backend ligaria tudo. */
export function renderHostEnv(store: StoreDeploy, hostEnv: string): string {
  for (const name of GENERATED_ENV) {
    if (new RegExp(`^\\s*${name}=`, "m").test(hostEnv)) {
      throw new Error(`stores/${store.slug}/host.env: ${name} vem do deploy.json; tire a linha`)
    }
  }
  const base = hostEnv.endsWith("\n") || hostEnv === "" ? hostEnv : `${hostEnv}\n`
  return (
    base +
    "# Acrescentado pelo gerador a partir do deploy.json.\n" +
    `STORE_SLUG=${store.slug}\n` +
    `STORE_PROFILE_PATH=/app/stores/${store.slug}/profile.json\n` +
    `STORE_FEATURES=${storeFeatures(store)}\n`
  )
}

/** Grava em outDir o compose.yml, o Caddyfile, o stores.tsv e um <slug>.host.env por loja. */
export function generate(storesDir: string, outDir: string): StoreDeploy[] {
  const stores = loadStores(storesDir)
  if (stores.length === 0) throw new Error(`${storesDir}: nenhuma loja encontrada`)

  mkdirSync(outDir, { recursive: true })
  writeFileSync(join(outDir, "compose.yml"), renderCompose(stores))
  writeFileSync(join(outDir, "Caddyfile"), renderCaddyfile(stores))
  writeFileSync(join(outDir, "stores.tsv"), renderStoresTsv(stores))
  for (const store of stores) {
    const hostEnv = readFileSync(join(storesDir, store.slug, "host.env"), "utf8")
    writeFileSync(join(outDir, `${store.slug}.host.env`), renderHostEnv(store, hostEnv))
  }
  return stores
}
