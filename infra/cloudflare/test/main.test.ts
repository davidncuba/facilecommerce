import { describe as suite, expect, it } from "vitest"
import { createApi } from "../src/api"
import { parseArgs, run } from "../src/main"
import { ssmSecrets, type Secrets } from "../src/secrets"

const TOKEN = "cf-token-muito-secreto"
const ORIGIN = "segredo-de-origem-0123456789abcdef"
const KEY = "-----BEGIN PRIVATE KEY-----\nchave\n-----END PRIVATE KEY-----\n"
const CERT = "-----BEGIN CERTIFICATE-----\ncert\n-----END CERTIFICATE-----\n"

interface Call {
  method: string
  path: string
  body?: any
}

const SES = {
  dkim: [1, 2, 3].map((i) => ({ name: `t${i}._domainkey.yespack.com.br`, value: `t${i}.dkim.amazonses.com` })),
  mailFrom: "envio.yespack.com.br",
  mailFromMx: "feedback-smtp.us-east-1.amazonses.com",
}

// Cloudflare em memória: começa com a zona vazia e guarda o que é escrito.
function fakeCloudflare(options: { zone?: string; deny?: RegExp; failWrite?: RegExp } = {}) {
  const calls: Call[] = []
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
  const ok = (result: unknown) => reply(200, { success: true, result, errors: [] })
  // Coleções por caminho; os entrypoints de ruleset guardam um objeto só.
  const store = new Map<string, any>()
  let ids = 0
  const fetchImpl = (async (input: string | URL, init: RequestInit = {}) => {
    const url = new URL(String(input))
    const path = url.pathname.replace("/client/v4", "")
    const method = init.method ?? "GET"
    const body = init.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ method, path, body })
    if (options.deny?.test(path)) {
      return reply(403, { success: false, errors: [{ code: 10000, message: "Authentication error" }] })
    }
    if (method !== "GET") {
      if (options.failWrite?.test(path)) {
        return reply(400, { success: false, errors: [{ code: 1, message: `valor ${ORIGIN} inválido` }] })
      }
      if (path === "/certificates") return ok({ certificate: CERT })
      const id = `novo-${++ids}`
      if (method === "PUT" && path.endsWith("/entrypoint")) {
        store.set(path, { id, rules: body.rules.map((rule: any) => ({ ...rule, id: `${id}-r` })) })
      } else if (method === "POST") {
        store.set(path, [...(store.get(path) ?? []), { ...body, id }])
      }
      return ok({ id })
    }
    if (path === "/zones") return ok([{ id: "z", name: options.zone ?? "yespack.com.br", account: { id: "acc" } }])
    if (path === "/user/tokens/verify") return ok({ status: "active" })
    if (path.endsWith("/entrypoint")) {
      return store.has(path)
        ? ok(store.get(path))
        : reply(404, { success: false, errors: [{ code: 10003, message: "not found" }] })
    }
    return ok(store.get(path) ?? [])
  }) as typeof fetch
  return { calls, fetchImpl }
}

function fakeSecrets(overrides: Partial<Secrets> = {}) {
  const reads: string[] = []
  const saved: { cert: string; key: string }[] = []
  const secrets: Secrets = {
    apiToken: async () => (reads.push("token"), TOKEN),
    accessEmails: async () => "dono@example.com",
    originAuthSecret: async () => (reads.push("origin-auth"), ORIGIN),
    hasOriginAuthSecret: async () => true,
    hasOriginCert: async () => false,
    saveOriginCert: async (cert, key) => void saved.push({ cert, key }),
    ses: async () => SES,
    ...overrides,
  }
  return { secrets, reads, saved }
}

async function execute(
  apply: boolean,
  cloudflare = fakeCloudflare(),
  ssm = fakeSecrets(),
  flags: { workspaceReady?: boolean; googleDkim?: string } = {}
) {
  const output: string[] = []
  let error = ""
  await run({
    apply,
    workspaceReady: flags.workspaceReady ?? true,
    googleDkim: flags.googleDkim ?? null,
    secrets: ssm.secrets,
    appIp: async () => "203.0.113.10",
    fetch: cloudflare.fetchImpl,
    createCsr: () => ({ key: KEY, csr: "CSR" }),
    log: (line) => output.push(line),
  }).catch((e: Error) => {
    error = e.message
  })
  const writes = cloudflare.calls.filter((call) => call.method !== "GET")
  return { output: output.join("\n"), error, writes, calls: cloudflare.calls, ...ssm }
}

const assertNoSecrets = (text: string) => {
  for (const secret of [TOKEN, ORIGIN, "PRIVATE KEY", "BEGIN CERTIFICATE", "Bearer"]) {
    expect(text).not.toContain(secret)
  }
}

suite("simulação", () => {
  it("só lê, não lê o segredo de origem e não imprime segredos", async () => {
    const result = await execute(false)
    expect(result.error).toBe("")
    expect(result.writes).toEqual([])
    expect(result.reads).toEqual(["token"])
    expect(result.saved).toEqual([])
    expect(result.output).toContain("api.yespack.com.br")
    expect(result.output).toContain("Simulação")
    assertNoSecrets(result.output)
  })
})

suite("aplicação", () => {
  it("aplica na ordem, grava cert e chave no SSM e não imprime segredos", async () => {
    const result = await execute(true)
    expect(result.error).toBe("")
    assertNoSecrets(result.output)
    expect(result.saved).toEqual([{ cert: CERT, key: KEY }])
    expect(result.writes.map((call) => `${call.method} ${call.path}`)).toEqual([
      "POST /certificates",
      "POST /zones/z/dns_records",
      "POST /zones/z/dns_records",
      "POST /zones/z/dns_records",
      ...Array(8).fill("POST /zones/z/dns_records"),
      "PUT /zones/z/rulesets/phases/http_config_settings/entrypoint",
      "PUT /zones/z/rulesets/phases/http_request_late_transform/entrypoint",
      "POST /accounts/acc/access/identity_providers",
      "POST /accounts/acc/access/policies",
      "POST /accounts/acc/access/policies",
      "POST /accounts/acc/access/apps",
      "POST /accounts/acc/access/apps",
      "POST /accounts/acc/access/apps",
    ])
    const [certificate, , , , , , , , , , , , ssl, header, otp, policy, bypass, admin, , acme] = result.writes.map((call) => call.body)
    expect(certificate).toEqual({
      csr: "CSR",
      hostnames: ["api.yespack.com.br", "admin.yespack.com.br"],
      request_type: "origin-ecc",
      requested_validity: 5475,
    })
    expect(ssl.rules[0]).toMatchObject({ action: "set_config", action_parameters: { ssl: "strict" } })
    expect(header.rules[0].action_parameters.headers).toEqual({
      "x-facile-origin-auth": { operation: "set", value: ORIGIN },
    })
    expect(otp.type).toBe("onetimepin")
    expect(policy).toMatchObject({ decision: "allow", include: [{ email: { email: "dono@example.com" } }] })
    expect(admin).toMatchObject({
      name: "facilecommerce-admin",
      domain: "admin.yespack.com.br",
      type: "self_hosted",
      session_duration: "24h",
      // ids devolvidos pelas criações do provedor (14º) e da política (15º)
      allowed_idps: ["novo-14"],
      policies: [{ id: "novo-15", precedence: 1 }],
    })
    expect(bypass).toEqual({
      name: "facilecommerce-acme-bypass",
      decision: "bypass",
      include: [{ everyone: {} }],
      exclude: [],
      require: [],
    })
    expect(acme).toEqual({
      name: "facilecommerce-homolog-acme",
      domain: "homolog.yespack.com.br/.well-known/acme-challenge",
      type: "self_hosted",
      session_duration: "24h",
      policies: [{ id: "novo-16", precedence: 1 }],
    })
  })

  it("rodar de novo não muda nada", async () => {
    const cloudflare = fakeCloudflare()
    const ssm = fakeSecrets()
    await execute(true, cloudflare, ssm)
    cloudflare.calls.length = 0
    ssm.secrets.hasOriginCert = async () => true
    const second = await execute(true, cloudflare, ssm)
    expect(second.error).toBe("")
    expect(second.writes).toEqual([])
    expect(second.output).toContain("Nada a fazer")
  })

  it("muda só a política quando a lista de e-mails muda, e a regra quando o segredo muda", async () => {
    const cloudflare = fakeCloudflare()
    await execute(true, cloudflare)
    cloudflare.calls.length = 0
    const result = await execute(
      true,
      cloudflare,
      fakeSecrets({
        hasOriginCert: async () => true,
        accessEmails: async () => "Novo@example.com, novo@example.com",
        originAuthSecret: async () => "outro-segredo-0123456789",
      })
    )
    expect(result.writes.map((call) => call.method)).toEqual(["PATCH", "PUT"])
    expect(result.writes[0].path).toMatch(/\/rulesets\/novo-\d+\/rules\/novo-\d+-r$/)
    expect(result.writes[1].body.include).toEqual([{ email: { email: "novo@example.com" } }])
    expect(result.output).not.toContain("outro-segredo")
  })

  it("recusa quando a zona não é exatamente yespack.com.br", async () => {
    const result = await execute(true, fakeCloudflare({ zone: "outra.com.br" }))
    expect(result.error).toContain("yespack.com.br")
    expect(result.writes).toEqual([])
  })

  it("sem permissão, não escreve e diz qual pedir", async () => {
    const result = await execute(true, fakeCloudflare({ deny: /dns_records|access\/apps/ }))
    expect(result.error).toContain("DNS")
    expect(result.error).toContain("Access: Apps and Policies")
    expect(result.writes).toEqual([])
    assertNoSecrets(result.error)
  })

  it("não escreve sem o segredo de origem no SSM", async () => {
    const result = await execute(true, fakeCloudflare(), fakeSecrets({ hasOriginAuthSecret: async () => false }))
    expect(result.error).toContain("/facilecommerce/edge/origin-auth-secret")
    expect(result.writes).toEqual([])
  })

  it("apaga o segredo de uma mensagem de erro da Cloudflare", async () => {
    const result = await execute(true, fakeCloudflare({ failWrite: /late_transform/ }))
    expect(result.error).toContain("inválido")
    assertNoSecrets(result.error)
  })
})

suite("cliente da API", () => {
  it("não repassa a mensagem do fetch, que pode trazer o token", async () => {
    const api = createApi(TOKEN, (async () => {
      throw new TypeError(`Headers.append: "Bearer ${TOKEN}" is an invalid header value.`)
    }) as typeof fetch)
    const error = await api.get("/zones", "Zone: Read").catch((e: Error) => e)
    assertNoSecrets(String((error as Error).message) + String((error as Error).cause ?? ""))
  })
})

suite("e-mail", () => {
  const dns = (writes: Call[]) => writes.filter((call) => call.path.endsWith("/dns_records")).map((call) => call.body)

  it("manda só os campos que a API aceita em cada tipo", async () => {
    const bodies = dns((await execute(true)).writes)
    expect(bodies).toContainEqual({
      type: "CNAME",
      name: "t1._domainkey.yespack.com.br",
      content: "t1.dkim.amazonses.com",
      proxied: false,
    })
    expect(bodies).toContainEqual({ type: "MX", name: "yespack.com.br", content: "smtp.google.com", priority: 1 })
    expect(bodies).toContainEqual({
      type: "TXT",
      name: "envio.yespack.com.br",
      content: "v=spf1 include:amazonses.com -all",
    })
  })

  it("sem --workspace-ready mostra o MX do Google como pendente e não o grava", async () => {
    const cloudflare = fakeCloudflare()
    const ssm = fakeSecrets()
    const first = await execute(true, cloudflare, ssm, { workspaceReady: false })
    expect(first.output).toContain("pendente")
    expect(dns(first.writes).map((body) => body.content)).not.toContain("smtp.google.com")
    cloudflare.calls.length = 0
    ssm.secrets.hasOriginCert = async () => true
    const second = await execute(true, cloudflare, ssm, { workspaceReady: false })
    expect(second.writes).toEqual([])
    expect(second.output).toContain("pendente")
    expect(second.output).not.toContain("Aplicado")
  })

  it("grava o DKIM do Google informado", async () => {
    const result = await execute(true, fakeCloudflare(), fakeSecrets(), { googleDkim: "v=DKIM1; k=rsa; p=AAAA" })
    expect(dns(result.writes)).toContainEqual({
      type: "TXT",
      name: "google._domainkey.yespack.com.br",
      content: "v=DKIM1; k=rsa; p=AAAA",
    })
  })

  it("lê os valores do SES no SSM", async () => {
    const names: string[] = []
    const ssm = {
      send: async (command: { input: { Name: string } }) => {
        names.push(command.input.Name)
        return { Parameter: { Value: command.input.Name.split("/").at(-1) } }
      },
    }
    expect(await ssmSecrets(ssm as never).ses()).toEqual({
      dkim: [1, 2, 3].map((i) => ({ name: `ses-dkim-${i}-name`, value: `ses-dkim-${i}-value` })),
      mailFrom: "ses-mail-from",
      mailFromMx: "ses-mail-from-mx",
    })
    expect(names.every((name) => name.startsWith("/facilecommerce/dns/"))).toBe(true)
  })

  it("parâmetro do SES ausente → pede o cdk deploy", async () => {
    const ssm = {
      send: async () => {
        throw Object.assign(new Error("x"), { name: "ParameterNotFound" })
      },
    }
    await expect(ssmSecrets(ssm as never).ses()).rejects.toThrow(
      /\/facilecommerce\/dns\/ses-.*cdk deploy.*FacileStore-yespack/
    )
  })

  it("lê as opções da linha de comando", () => {
    expect(parseArgs([])).toEqual({ apply: false, workspaceReady: false, googleDkim: null })
    expect(parseArgs(["--apply", "--workspace-ready", "--google-dkim", "v=DKIM1; p=A"])).toEqual({
      apply: true,
      workspaceReady: true,
      googleDkim: "v=DKIM1; p=A",
    })
    for (const args of [["--outra"], ["--google-dkim"], ["--google-dkim", "--apply"]]) {
      expect(() => parseArgs(args)).toThrow(/Uso/)
    }
  })
})
