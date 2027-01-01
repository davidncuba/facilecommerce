import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import {
  generate,
  loadStores,
  renderCaddyfile,
  renderCompose,
  renderHostEnv,
  renderStoresTsv,
  type StoreDeploy,
} from "../src/index"

const realStores = fileURLToPath(new URL("../../../stores", import.meta.url))
const fixture = (name: string) =>
  readFileSync(fileURLToPath(new URL(`fixtures/${name}`, import.meta.url)), "utf8")

const yespack = loadStores(realStores).find((store) => store.slug === "yespack")!

function store(slug: string, zone: string, port: number, extra: Partial<StoreDeploy> = {}): StoreDeploy {
  return {
    ...yespack,
    slug,
    zone,
    domains: { api: `${slug}-api.${zone}`, admin: `${slug}-admin.${zone}` },
    storefront: { host: null, origins: [] },
    port,
    database: `fc_${slug}`,
    memLimit: "700m",
    nodeHeapMb: 512,
    features: { payments: null, shipping: null, email: false, files: "local" },
    email: null,
    ...extra,
  }
}

const teste = store("teste", "yespack.com.br", 9001)
const makecub = store("makecub", "makecub.co.uk", 9002, {
  domains: { api: "api.makecub.co.uk", admin: "admin.makecub.co.uk" },
})

// A única troca para a Yespack sozinha: NODE_OPTIONS sai do env_file e vai
// para o environment do serviço (o caminho do env_file continua o mesmo).
const composeDifferences: [string, string][] = [
  [
    "        format: raw\n    ports:\n      - \"127.0.0.1:9000:9000\"",
    "        format: raw\n    environment:\n      NODE_OPTIONS: \"--max-old-space-size=1024\"\n    ports:\n      - \"127.0.0.1:9000:9000\"",
  ],
]

// O snippet do proxy passa a ter o nome da loja.
const caddyDifferences: [string, string][] = [
  ["(backend) {", "(backend_yespack) {"],
  ["\t\timport backend\n\t}\n}\n\n# Atrás", "\t\timport backend_yespack\n\t}\n}\n\n# Atrás"],
  ["\t\timport backend\n\t}\n}\n\n# Qualquer", "\t\timport backend_yespack\n\t}\n}\n\n# Qualquer"],
]

function applyDifferences(text: string, differences: [string, string][]) {
  return differences.reduce((result, [from, to]) => {
    expect(result.split(from)).toHaveLength(2)
    return result.replace(from, to)
  }, text)
}

describe("renderCompose", () => {
  it("para a Yespack sozinha, é o compose.yml de antes com NODE_OPTIONS no environment", () => {
    expect(renderCompose([yespack])).toBe(applyDifferences(fixture("yespack-compose.yml"), composeDifferences))
  })

  it("dá um serviço por loja, com porta, memória, heap e grupo de logs de cada uma", () => {
    const compose = renderCompose([yespack, teste])

    expect(compose).toContain("  backend-yespack:\n")
    expect(compose).toContain('      - "127.0.0.1:9000:9000"')
    expect(compose).toContain(
      [
        "  backend-teste:",
        "    image: ${IMAGE:?IMAGE não definida}",
        "    restart: unless-stopped",
        "    # O CMD é `npx`, que como PID 1 não repassa bem os sinais.",
        "    init: true",
        "    mem_limit: 700m",
        "    env_file:",
        "      - path: ${FACILE_ETC:-/etc/facilecommerce}/teste.env",
        "        format: raw",
        "    environment:",
        '      NODE_OPTIONS: "--max-old-space-size=512"',
        "    ports:",
        '      - "127.0.0.1:9001:9000"',
        "    depends_on:",
        "      - redis",
        "    logging:",
        "      <<: *logging",
        "      options:",
        "        <<: *logging-options",
        "        awslogs-group: /facilecommerce/teste",
        "        awslogs-stream: backend-teste",
        "",
      ].join("\n")
    )
    // Caddy e Redis continuam no grupo da Yespack.
    expect(compose.match(/awslogs-group:/g)).toHaveLength(2)
    expect(compose).toContain("    awslogs-group: /facilecommerce/yespack\n")
  })
})

describe("renderCaddyfile", () => {
  it("para a Yespack sozinha, é o Caddyfile de antes com o snippet do proxy por loja", () => {
    expect(renderCaddyfile([yespack])).toBe(applyDifferences(fixture("yespack-Caddyfile"), caddyDifferences))
  })

  it("dá os hosts de uma loja nova na zona antiga com o certificado antigo", () => {
    const caddy = renderCaddyfile([yespack, teste])

    expect(caddy).toContain(
      [
        "(backend_teste) {",
        "\trequest_header -x-facile-origin-auth",
        "\treverse_proxy backend-teste:9000 {",
      ].join("\n")
    )
    expect(caddy).toContain(
      "teste-api.yespack.com.br {\n\timport origin_tls\n\troute {\n\t\timport origin_guard\n" +
        "\t\t@admin path /app /app/* /admin /admin/* /auth/user /auth/user/*\n" +
        "\t\trespond @admin 404\n\t\timport backend_teste\n"
    )
    expect(caddy).toContain(
      "teste-admin.yespack.com.br {\n\timport origin_tls\n\troute {\n\t\timport origin_guard\n" +
        "\t\t@not_admin not path /app /app/* /admin /admin/* /auth /auth/*\n" +
        "\t\trespond @not_admin 404\n\t\timport backend_teste\n"
    )
    expect(caddy).toContain(
      "http://api.yespack.com.br, http://admin.yespack.com.br, " +
        "http://teste-api.yespack.com.br, http://teste-admin.yespack.com.br {"
    )
    expect(caddy.match(/\ttls /g)).toHaveLength(1)
  })

  it("usa a pasta da borda da zona para uma loja em outra zona", () => {
    const caddy = renderCaddyfile([yespack, makecub])

    expect(caddy).toContain(
      "(origin_tls_makecub_co_uk) {\n" +
        "\ttls /etc/facilecommerce/edge/makecub.co.uk/origin.pem /etc/facilecommerce/edge/makecub.co.uk/origin-key.pem\n}"
    )
    expect(caddy).toContain("api.makecub.co.uk {\n\timport origin_tls_makecub_co_uk\n")
    expect(caddy).toContain("admin.makecub.co.uk {\n\timport origin_tls_makecub_co_uk\n")
    expect(caddy).toContain("api.yespack.com.br {\n\timport origin_tls\n")
  })
})

describe("renderStoresTsv", () => {
  it("dá uma linha por loja, com as colunas na ordem do deploy.sh", () => {
    expect(renderStoresTsv([yespack, teste, makecub])).toBe(
      [
        [
          "yespack", "9000", "fc_yespack", "/facilecommerce/yespack/", "facilecommerce/db/yespack",
          "payments,shipping,email,files", "",
          "/facilecommerce/edge/origin-cert", "/facilecommerce/edge/origin-key",
        ],
        [
          "teste", "9001", "fc_teste", "/facilecommerce/teste/", "facilecommerce/db/teste", "", "",
          "/facilecommerce/edge/origin-cert", "/facilecommerce/edge/origin-key",
        ],
        [
          "makecub", "9002", "fc_makecub", "/facilecommerce/makecub/", "facilecommerce/db/makecub", "",
          "makecub.co.uk",
          "/facilecommerce/edge/makecub.co.uk/origin-cert", "/facilecommerce/edge/makecub.co.uk/origin-key",
        ],
      ]
        .map((columns) => columns.join("\t") + "\n")
        .join("")
    )
  })

  it("só põe em features o que a loja usa", () => {
    const some = store("alfa", "yespack.com.br", 9003, {
      features: { payments: null, shipping: "melhorenvio", email: false, files: "s3" },
    })
    expect(renderStoresTsv([some]).split("\t")[5]).toBe("shipping,files")
  })
})

describe("renderHostEnv", () => {
  it("acrescenta slug, perfil e features ao host.env", () => {
    expect(renderHostEnv(yespack, "# comentário\nA=1\nB=2")).toBe(
      "# comentário\nA=1\nB=2\n" +
        "# Acrescentado pelo gerador a partir do deploy.json.\n" +
        "STORE_SLUG=yespack\n" +
        "STORE_PROFILE_PATH=/app/stores/yespack/profile.json\n" +
        "STORE_FEATURES=payments,shipping,email,files\n"
    )
  })

  it("escreve STORE_FEATURES vazia para a loja sem features", () => {
    expect(renderHostEnv(teste, "A=1\n")).toMatch(/\nSTORE_FEATURES=\n$/)
  })

  it.each(["STORE_SLUG", "STORE_PROFILE_PATH", "STORE_FEATURES", "NODE_OPTIONS"])(
    "recusa %s no host.env, que vem do deploy.json",
    (name) => {
      expect(() => renderHostEnv(teste, `A=1\n${name}=x\n`)).toThrow(new RegExp(`teste.*${name}`))
    }
  )
})

describe("generate", () => {
  let dir: string
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "gerador-"))
  })
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  it("grava compose.yml, Caddyfile, stores.tsv e um host.env por loja", () => {
    const stores = join(dir, "stores")
    cpSync(join(realStores, "yespack"), join(stores, "yespack"), { recursive: true })
    mkdirSync(join(stores, "teste"))
    writeFileSync(join(stores, "teste", "deploy.json"), JSON.stringify(teste))
    writeFileSync(join(stores, "teste", "profile.json"), "{}")
    writeFileSync(join(stores, "teste", "host.env"), "REDIS_URL=redis://redis:6379/1\n")
    const out = join(dir, "out")

    generate(stores, out)

    expect(readdirSync(out).sort()).toEqual(
      ["Caddyfile", "compose.yml", "stores.tsv", "teste.host.env", "yespack.host.env"].sort()
    )
    expect(readFileSync(join(out, "compose.yml"), "utf8")).toBe(renderCompose([teste, yespack]))
    expect(readFileSync(join(out, "teste.host.env"), "utf8")).toContain("REDIS_URL=redis://redis:6379/1\n")
    expect(readFileSync(join(out, "teste.host.env"), "utf8")).toMatch(/\nSTORE_FEATURES=\n$/)
    expect(readFileSync(join(out, "yespack.host.env"), "utf8")).toBe(
      renderHostEnv(yespack, readFileSync(join(realStores, "yespack", "host.env"), "utf8"))
    )
  })
})
