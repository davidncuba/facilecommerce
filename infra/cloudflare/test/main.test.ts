import { join } from "node:path"
import { loadStores, type StoreDeploy } from "@facilecommerce/infra-stores"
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

// Só a Yespack: uma loja nova em stores/ não muda o que estes testes esperam.
const STORES = loadStores(join(import.meta.dirname, "../../../stores")).filter((store) => store.slug === "yespack")
const TESTE: StoreDeploy = {
  ...STORES[0],
  slug: "teste",
  domains: { api: "api-teste.yespack.com.br", admin: "admin-teste.yespack.com.br" },
  storefront: { host: null, origins: [] },
  port: 9001,
  database: "fc_teste",
  features: { ...STORES[0].features, email: false },
  email: null,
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
  const saved: { parameter: string; cert: string; key: string; hostnames: string[] }[] = []
  const secrets: Secrets = {
    apiToken: async () => (reads.push("token"), TOKEN),
    accessEmails: async () => "dono@example.com",
    originAuthSecret: async () => (reads.push("origin-auth"), ORIGIN),
    hasOriginAuthSecret: async () => true,
    hasOriginCert: async () => false,
    // A última lista gravada, como o SSM devolveria.
    originCertHostnames: async () => saved.at(-1)?.hostnames ?? null,
    saveOriginCert: async (edge, cert, key, hostnames) =>
      void saved.push({ parameter: edge.originCertParameter, cert, key, hostnames }),
    ses: async (store) => (reads.push(`ses:${store.slug}`), SES),
    ...overrides,
  }
  return { secrets, reads, saved }
}

async function execute(
  apply: boolean,
  cloudflare = fakeCloudflare(),
  ssm = fakeSecrets(),
  flags: { workspaceReady?: boolean; googleDkim?: string; zone?: string; stores?: StoreDeploy[] } = {}
) {
  const output: string[] = []
  let error = ""
  await run({
    apply,
    zone: flags.zone ?? "yespack.com.br",
    stores: flags.stores ?? STORES,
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
    expect(result.reads).toEqual(["ses:yespack", "token"])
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
    expect(result.saved).toEqual([
      {
        parameter: "/facilecommerce/edge/origin-cert",
        cert: CERT,
        key: KEY,
        hostnames: ["api.yespack.com.br", "admin.yespack.com.br"],
      },
    ])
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
    expect(await ssmSecrets(ssm as never).ses(STORES[0])).toEqual({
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
    await expect(ssmSecrets(ssm as never).ses(STORES[0])).rejects.toThrow(
      /\/facilecommerce\/dns\/ses-.*cdk deploy.*FacileStore-yespack/
    )
    await expect(ssmSecrets(ssm as never).ses(TESTE)).rejects.toThrow(
      /\/facilecommerce\/dns\/teste\/ses-.*cdk deploy.*FacileStore-teste/
    )
  })

  it("lê as opções da linha de comando", () => {
    expect(parseArgs([])).toEqual({ apply: false, workspaceReady: false, googleDkim: null, zone: "yespack.com.br" })
    expect(
      parseArgs(["--apply", "--workspace-ready", "--google-dkim", "v=DKIM1; p=A", "--zone", "makecub.co.uk"])
    ).toEqual({
      apply: true,
      workspaceReady: true,
      googleDkim: "v=DKIM1; p=A",
      zone: "makecub.co.uk",
    })
    for (const args of [["--outra"], ["--google-dkim"], ["--google-dkim", "--apply"], ["--zone"], ["--zone", "--apply"]]) {
      expect(() => parseArgs(args)).toThrow(/Uso/)
    }
  })
})

suite("várias lojas", () => {
  it("zona sem lojas para antes de qualquer leitura", async () => {
    const result = await execute(false, fakeCloudflare(), fakeSecrets(), { zone: "makecub.co.uk" })
    expect(result.error).toMatch(/nenhuma loja na zona makecub\.co\.uk/)
    expect(result.calls).toEqual([])
    expect(result.reads).toEqual([])
  })

  it("o estado de hoje, sem o parâmetro da lista, não tem nada a fazer", async () => {
    const cloudflare = fakeCloudflare()
    await execute(true, cloudflare)
    cloudflare.calls.length = 0
    const today = fakeSecrets({ hasOriginCert: async () => true, originCertHostnames: async () => null })
    const result = await execute(false, cloudflare, today)
    expect(result.error).toBe("")
    expect(result.writes).toEqual([])
    expect(result.output).toContain("Nada a fazer")
  })

  it("loja nova na zona: a simulação mostra a reemissão sem emitir", async () => {
    const cloudflare = fakeCloudflare()
    const ssm = fakeSecrets()
    await execute(true, cloudflare, ssm)
    cloudflare.calls.length = 0
    ssm.secrets.hasOriginCert = async () => true
    const result = await execute(false, cloudflare, ssm, { stores: [...STORES, TESTE] })
    expect(result.error).toBe("")
    expect(result.writes).toEqual([])
    expect(ssm.saved).toHaveLength(1)
    expect(result.output).toContain("reemitir o certificado de origem")
    expect(result.output).toContain("api-teste.yespack.com.br")
    expect(result.reads).not.toContain("ses:teste")
  })

  it("loja nova na zona: reemite com os quatro nomes, regrava no SSM e não apaga nada", async () => {
    const cloudflare = fakeCloudflare()
    const ssm = fakeSecrets()
    await execute(true, cloudflare, ssm)
    cloudflare.calls.length = 0
    ssm.secrets.hasOriginCert = async () => true
    const result = await execute(true, cloudflare, ssm, { stores: [...STORES, TESTE] })
    expect(result.error).toBe("")
    assertNoSecrets(result.output)
    const four = ["api.yespack.com.br", "admin.yespack.com.br", "api-teste.yespack.com.br", "admin-teste.yespack.com.br"]
    expect(result.writes[0]).toEqual({
      method: "POST",
      path: "/certificates",
      body: { csr: "CSR", hostnames: four, request_type: "origin-ecc", requested_validity: 5475 },
    })
    expect(ssm.saved.at(-1)).toEqual({ parameter: "/facilecommerce/edge/origin-cert", cert: CERT, key: KEY, hostnames: four })
    expect(result.writes.some((call) => call.method === "DELETE")).toBe(false)
    expect(result.output).toContain("revogado no painel")
    const apps = result.writes.filter((call) => call.path.endsWith("/access/apps")).map((call) => call.body.name)
    expect(apps).toEqual(["facilecommerce-teste-admin"])
    // Rodar de novo não reemite (o falso não guarda os PATCH das regras).
    cloudflare.calls.length = 0
    const saves = ssm.saved.length
    const again = await execute(false, cloudflare, ssm, { stores: [...STORES, TESTE] })
    expect(again.error).toBe("")
    expect(again.output).not.toContain("certificado")
    expect(ssm.saved).toHaveLength(saves)
  })
})

suite("SSM do certificado", () => {
  const recorder = (values: Record<string, string> = {}) => {
    const sent: { command: string; input: any }[] = []
    const ssm = {
      send: async (command: { constructor: { name: string }; input: any }) => {
        sent.push({ command: command.constructor.name, input: command.input })
        if (command.constructor.name !== "GetParameterCommand") return {}
        const value = values[command.input.Name]
        if (value === undefined) throw Object.assign(new Error("x"), { name: "ParameterNotFound" })
        return { Parameter: { Value: value } }
      },
    }
    return { sent, secrets: ssmSecrets(ssm as never) }
  }
  const EDGE = {
    originCertParameter: "/facilecommerce/edge/makecub.co.uk/origin-cert",
    originKeyParameter: "/facilecommerce/edge/makecub.co.uk/origin-key",
    originCertHostnamesParameter: "/facilecommerce/edge/makecub.co.uk/origin-cert-hostnames",
  }

  it("grava chave, certificado e por último a lista, sobrescrevendo", async () => {
    const { sent, secrets } = recorder()
    await secrets.saveOriginCert(EDGE, CERT, KEY, ["api.makecub.co.uk", "admin.makecub.co.uk"])
    const puts = sent.filter((s) => s.command === "PutParameterCommand").map((s) => s.input)
    expect(puts.map((p) => [p.Name, p.Overwrite])).toEqual([
      [EDGE.originKeyParameter, true],
      [EDGE.originCertParameter, true],
      [EDGE.originCertHostnamesParameter, true],
    ])
    expect(puts[2].Value).toBe("api.makecub.co.uk,admin.makecub.co.uk")
  })

  it("falha ao gravar o certificado numa reemissão: não grava a lista e manda rodar o apply de novo", async () => {
    const sent: string[] = []
    const ssm = {
      send: async (command: { constructor: { name: string }; input: any }) => {
        if (command.constructor.name === "PutParameterCommand") {
          if (command.input.Name === EDGE.originCertParameter) {
            throw Object.assign(new Error(`valor ${CERT}`), { name: "ThrottlingException" })
          }
          sent.push(command.input.Name)
        }
        return {}
      },
    }
    const error = await ssmSecrets(ssm as never)
      .saveOriginCert(EDGE, CERT, KEY, ["api.makecub.co.uk", "admin.makecub.co.uk", "api2.makecub.co.uk"])
      .catch((e: Error) => e)
    expect(error).toBeInstanceOf(Error)
    const message = (error as Error).message
    expect(message).toContain(`Falha ao gravar ${EDGE.originCertParameter}`)
    expect(message).toContain("rode o apply de novo antes de qualquer deploy")
    expect(message).not.toContain(CERT)
    expect(sent).toEqual([EDGE.originKeyParameter])
  })

  it("lê a lista da zona, ou nada quando o parâmetro não existe", async () => {
    const { secrets } = recorder({ [EDGE.originCertHostnamesParameter]: "api.makecub.co.uk, admin.makecub.co.uk" })
    expect(await secrets.originCertHostnames(EDGE)).toEqual(["api.makecub.co.uk", "admin.makecub.co.uk"])
    expect(await recorder().secrets.originCertHostnames(EDGE)).toBeNull()
  })

  it("confere o certificado e a chave nos parâmetros da zona", async () => {
    const both = recorder({ [EDGE.originCertParameter]: "c", [EDGE.originKeyParameter]: "k" })
    expect(await both.secrets.hasOriginCert(EDGE)).toBe(true)
    expect(await recorder({ [EDGE.originCertParameter]: "c" }).secrets.hasOriginCert(EDGE)).toBe(false)
  })
})
