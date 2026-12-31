import { describe as suite, expect, it } from "vitest"
import { desiredState, type MailRecord, type Ses } from "../src/desired"
import { describe, plan, type Action, type Current } from "../src/plan"

const IP = "203.0.113.10"
const EMAILS = ["dono@example.com", "socio@example.com"]
const SES: Ses = {
  dkim: [1, 2, 3].map((i) => ({ name: `t${i}._domainkey.yespack.com.br`, value: `t${i}.dkim.amazonses.com` })),
  mailFrom: "envio.yespack.com.br",
  mailFromMx: "feedback-smtp.us-east-1.amazonses.com",
}
const INPUT = { appIp: IP, accessEmails: EMAILS, ses: SES, googleDkim: null, workspaceReady: true }
const desired = desiredState(INPUT)
const [emailPolicy, bypassPolicy] = desired.policies
const ACME = "homolog.yespack.com.br/.well-known/acme-challenge"
const HOSTS = ["api.yespack.com.br", "admin.yespack.com.br", "homolog.yespack.com.br"]

const empty = (): Current => ({
  dns: [],
  configRuleset: null,
  transformRuleset: null,
  originCertExists: false,
  access: { otpId: null, policies: [], apps: [] },
})

// O estado de uma conta já configurada como o desejado.
const configured = (): Current => ({
  dns: [
    ...desired.dns.map((record, i) => ({ id: `dns${i}`, ...record })),
    ...desired.mail.map(({ match, pending, ...record }, i) => ({ id: `mail${i}`, proxied: false, ...record })),
  ],
  configRuleset: {
    id: "rs-config",
    rules: [
      {
        id: "r-ssl",
        ref: desired.sslRule.ref,
        expression: desired.sslRule.expression,
        action: "set_config",
        enabled: true,
        ssl: "strict",
        headers: [],
      },
    ],
  },
  transformRuleset: {
    id: "rs-transform",
    rules: [
      {
        id: "r-header",
        ref: desired.headerRule.ref,
        expression: desired.headerRule.expression,
        action: "rewrite",
        enabled: true,
        headers: ["x-facile-origin-auth"],
        headerValueMatches: true,
      },
    ],
  },
  originCertExists: true,
  access: {
    otpId: "otp",
    policies: [
      {
        id: "pol",
        name: emailPolicy.name,
        decision: "allow",
        emails: EMAILS,
        everyone: false,
        hasOtherRules: false,
      },
      {
        id: "pol-bypass",
        name: bypassPolicy.name,
        decision: "bypass",
        emails: [],
        everyone: true,
        hasOtherRules: false,
      },
    ],
    apps: desired.apps.map((app, i) => ({
      id: `app${i}`,
      name: app.name,
      domain: app.domain,
      type: "self_hosted",
      sessionDuration: "24h",
      // Um aplicativo de bypass não tem login.
      allowedIdps: app.policy === bypassPolicy.name ? [] : ["otp"],
      policyIds: [app.policy === bypassPolicy.name ? "pol-bypass" : "pol"],
    })),
  },
})

const kinds = (actions: Action[]) => actions.map((action) => action.kind)

suite("zona vazia", () => {
  const actions = plan(desired, empty())

  it("cria os três registros com proxy", () => {
    const records = actions.flatMap((a) => (a.kind === "dns-create" ? [a.record] : []))
    expect(records).toEqual([
      { type: "A", name: "api.yespack.com.br", content: IP, proxied: true },
      { type: "A", name: "admin.yespack.com.br", content: IP, proxied: true },
      { type: "CNAME", name: "homolog.yespack.com.br", content: "cname.vercel-dns.com", proxied: true },
    ])
  })

  it("aplica na ordem certificado, DNS, regras, Access", () => {
    expect(kinds(actions)).toEqual([
      "origin-cert",
      "dns-create",
      "dns-create",
      "dns-create",
      ...Array(8).fill("mail-create"),
      "ruleset-create",
      "ruleset-create",
      "otp-create",
      "policy-create",
      "policy-create",
      "app-create",
      "app-create",
      "app-create",
    ])
  })
})

it("tudo certo: nenhuma ação", () => {
  expect(plan(desired, configured())).toEqual([])
})

suite("DNS", () => {
  it("atualiza o registro com IP diferente ou sem proxy", () => {
    const current = configured()
    current.dns[0].content = "198.51.100.1"
    current.dns[2].proxied = false
    const actions = plan(desired, current)
    expect(actions).toEqual([
      { kind: "dns-update", id: "dns0", record: desired.dns[0] },
      { kind: "dns-update", id: "dns2", record: desired.dns[2] },
    ])
  })

  it("nunca toca yespack.com.br nem www", () => {
    for (const base of [empty(), configured()]) {
      for (const name of ["yespack.com.br", "www.yespack.com.br"]) {
        base.dns.push(
          { id: `a-${name}`, type: "A", name, content: "198.51.100.1", proxied: false },
          { id: `c-${name}`, type: "CNAME", name, content: "outro.example", proxied: true }
        )
      }
      for (const action of plan(desired, base)) {
        if (action.kind !== "dns-create" && action.kind !== "dns-update") continue
        expect(HOSTS).toContain(action.record.name)
        if (action.kind === "dns-update") expect(action.id).not.toMatch(/yespack/)
      }
    }
  })

  it("recusa um estado desejado que escreva em yespack.com.br ou www", () => {
    for (const name of ["yespack.com.br", "www.yespack.com.br"]) {
      const forged = { ...desired, dns: [{ ...desired.dns[0], name }] }
      expect(() => plan(forged, empty())).toThrow(/não escreve/)
    }
  })

  it("para quando há registro conflitante, sem apagar nada", () => {
    const current = configured()
    current.dns.push({ id: "x", type: "AAAA", name: "api.yespack.com.br", content: "2001:db8::1", proxied: true })
    expect(() => plan(desired, current)).toThrow(/api\.yespack\.com\.br.*AAAA/)
  })

  it("ignora registros TXT no mesmo nome", () => {
    const current = configured()
    current.dns.push({ id: "t", type: "TXT", name: "api.yespack.com.br", content: "v", proxied: false })
    expect(plan(desired, current)).toEqual([])
  })
})

suite("regras", () => {
  it("cria a regra de SSL strict para os três hosts", () => {
    for (const host of HOSTS) expect(desired.sslRule.expression).toContain(`"${host}"`)
    const current = configured()
    current.configRuleset!.rules = []
    expect(plan(desired, current)).toEqual([
      { kind: "rule-add", phase: "http_config_settings", rulesetId: "rs-config", rule: desired.sslRule },
    ])
  })

  it("atualiza a regra de SSL que mudou, sem mexer nas outras", () => {
    const current = configured()
    current.configRuleset!.rules[0].ssl = "full"
    current.configRuleset!.rules.push({
      id: "alheia",
      ref: "alheia",
      expression: "true",
      action: "set_config",
      enabled: true,
      ssl: "flexible",
      headers: [],
    })
    expect(plan(desired, current)).toEqual([
      {
        kind: "rule-update",
        phase: "http_config_settings",
        rulesetId: "rs-config",
        ruleId: "r-ssl",
        rule: desired.sslRule,
      },
    ])
  })

  it("põe x-facile-origin-auth nos três hosts", () => {
    for (const host of HOSTS) expect(desired.headerRule.expression).toContain(`"${host}"`)
    expect(desired.headerRule.header).toBe("x-facile-origin-auth")
  })

  it("regrava o cabeçalho quando o segredo mudou", () => {
    const current = configured()
    current.transformRuleset!.rules[0].headerValueMatches = false
    expect(kinds(plan(desired, current))).toEqual(["rule-update"])
  })

  it("sem o segredo para comparar (simulação), não propõe mudança", () => {
    const current = configured()
    delete current.transformRuleset!.rules[0].headerValueMatches
    expect(plan(desired, current)).toEqual([])
  })
})

suite("certificado de origem", () => {
  it("é pedido só quando não existe no SSM", () => {
    const current = configured()
    current.originCertExists = false
    expect(plan(desired, current)).toEqual([
      {
        kind: "origin-cert",
        hostnames: ["api.yespack.com.br", "admin.yespack.com.br"],
        validityDays: 5475,
        requestType: "origin-ecc",
      },
    ])
  })
})

suite("Access", () => {
  it("cria os três aplicativos, sessão de 24 h, e as duas políticas", () => {
    expect(desired.apps).toEqual([
      {
        name: "facilecommerce-admin",
        domain: "admin.yespack.com.br",
        sessionDuration: "24h",
        policy: "facilecommerce-emails",
      },
      {
        name: "facilecommerce-homolog",
        domain: "homolog.yespack.com.br",
        sessionDuration: "24h",
        policy: "facilecommerce-emails",
      },
      {
        name: "facilecommerce-homolog-acme",
        domain: ACME,
        sessionDuration: "24h",
        policy: "facilecommerce-acme-bypass",
      },
    ])
    expect(desired.policies).toEqual([
      { name: "facilecommerce-emails", decision: "allow", emails: EMAILS },
      { name: "facilecommerce-acme-bypass", decision: "bypass", emails: [] },
    ])
  })

  it("atualiza a política quando a lista de e-mails muda", () => {
    const next = desiredState({ ...INPUT, accessEmails: ["novo@example.com"] })
    expect(plan(next, configured())).toEqual([{ kind: "policy-update", id: "pol", policy: next.policies[0] }])
  })

  it("atualiza a política que ganhou outra regra de entrada", () => {
    const current = configured()
    current.access.policies[0].hasOtherRules = true
    expect(kinds(plan(desired, current))).toEqual(["policy-update"])
  })

  // O desafio HTTP-01 da Vercel precisa passar sem o login do Access.
  it("cria só o bypass do ACME numa conta que ainda não o tem", () => {
    const current = configured()
    current.access.policies.pop()
    current.access.apps.pop()
    expect(plan(desired, current)).toEqual([
      { kind: "policy-create", policy: bypassPolicy },
      { kind: "app-create", app: desired.apps[2] },
    ])
  })

  it("corrige a política de bypass alterada", () => {
    for (const change of [{ decision: "allow" }, { everyone: false }, { hasOtherRules: true }]) {
      const current = configured()
      Object.assign(current.access.policies[1], change)
      expect(plan(desired, current)).toEqual([{ kind: "policy-update", id: "pol-bypass", policy: bypassPolicy }])
    }
  })

  it("tira o 'todos' que alguém pôs na política de e-mails", () => {
    const current = configured()
    current.access.policies[0].everyone = true
    expect(kinds(plan(desired, current))).toEqual(["policy-update"])
  })

  it("corrige o aplicativo do ACME com outro caminho ou outra política", () => {
    for (const change of [{ domain: "homolog.yespack.com.br/.well-known" }, { policyIds: ["pol"] }]) {
      const current = configured()
      Object.assign(current.access.apps[2], change)
      expect(plan(desired, current)).toEqual([{ kind: "app-update", id: "app2", app: desired.apps[2] }])
    }
  })

  it("avisa que um aplicativo achado só pelo domínio será substituído", () => {
    const current = configured()
    current.access.apps[0].name = "painel antigo"
    const actions = plan(desired, current)
    expect(actions).toEqual([{ kind: "app-update", id: "app0", app: desired.apps[0], replaces: "painel antigo" }])
    expect(describe(actions[0])).toContain("substituir o aplicativo existente painel antigo por facilecommerce-admin")
  })

  it("corrige aplicativo com outra sessão, outro login ou outra política", () => {
    for (const change of [
      { sessionDuration: "720h" },
      { allowedIdps: [] },
      { policyIds: ["pol", "bypass"] },
    ]) {
      const current = configured()
      Object.assign(current.access.apps[0], change)
      expect(plan(desired, current)).toEqual([{ kind: "app-update", id: "app0", app: desired.apps[0] }])
    }
  })
})

suite("descrição", () => {
  it("descreve todas as ações sem segredos nem e-mails", () => {
    const text = plan(desired, empty()).map(describe).join("\n")
    expect(text).toContain("x-facile-origin-auth")
    expect(text).toContain("api.yespack.com.br")
    expect(text).not.toContain("dono@example.com")
  })
})

suite("e-mail", () => {
  const ROOT = "yespack.com.br"
  const DMARC = "v=DMARC1; p=reject; rua=mailto:contato@yespack.com.br"
  const SPF = "v=spf1 include:_spf.google.com -all"
  const GOOGLE_MX: MailRecord = { type: "MX", name: ROOT, content: "smtp.google.com", priority: 1, match: "exact" }
  const record = (id: string, type: string, name: string, content: string, priority?: number) => ({
    id,
    type,
    name,
    content,
    proxied: false,
    ...(priority === undefined ? {} : { priority }),
  })
  // A zona como está hoje: sem e-mail, com o resto já configurado.
  const parked = (): Current => {
    const current = configured()
    current.dns = [
      ...current.dns.filter((c) => c.id.startsWith("dns")),
      record("mx0", "MX", ROOT, ".", 0),
      record("spf", "TXT", ROOT, '"v=spf1 -all"'),
      record("verify", "TXT", ROOT, "google-site-verification=abc"),
      record("dmarc", "TXT", "_dmarc.yespack.com.br", "v=DMARC1; p=reject; sp=reject"),
    ]
    return current
  }
  const written = (actions: Action[]) =>
    actions.flatMap((a) => (a.kind === "mail-create" || a.kind === "mail-update" ? [a] : []))
  const on = (actions: Action[], type: string, name: string) =>
    written(actions).filter((a) => a.record.type === type && a.record.name === name)

  it("cria os CNAMEs do DKIM do SES e o MAIL FROM", () => {
    const actions = plan(desired, parked())
    for (const i of [1, 2, 3]) {
      const name = `t${i}._domainkey.yespack.com.br`
      expect(on(actions, "CNAME", name)).toEqual([
        {
          kind: "mail-create",
          record: { type: "CNAME", name, content: `t${i}.dkim.amazonses.com`, match: "exact" },
        },
      ])
    }
    expect(on(actions, "MX", "envio.yespack.com.br")[0].record).toMatchObject({
      content: "feedback-smtp.us-east-1.amazonses.com",
      priority: 10,
    })
    expect(on(actions, "TXT", "envio.yespack.com.br")[0].record.content).toBe("v=spf1 include:amazonses.com -all")
  })

  it("normaliza os nomes e valores do DKIM", () => {
    const dkim = [{ name: "AbC._domainkey.yespack.com.br.", value: "abc.dkim.amazonses.com." }, { name: "x._domainkey", value: "x.dkim.amazonses.com" }]
    const { mail } = desiredState({ ...INPUT, ses: { ...SES, dkim } })
    expect(mail.slice(0, 2).map((r) => [r.name, r.content])).toEqual([
      ["abc._domainkey.yespack.com.br", "abc.dkim.amazonses.com"],
      ["x._domainkey.yespack.com.br", "x.dkim.amazonses.com"],
    ])
  })

  it("recusa um MAIL FROM no raiz, no www ou fora da zona", () => {
    for (const mailFrom of [ROOT, `www.${ROOT}`, "envio.outra.com.br"]) {
      expect(() => desiredState({ ...INPUT, ses: { ...SES, mailFrom } })).toThrow(/MAIL FROM/)
    }
  })

  it("troca o MX nulo pelo do Google só com workspace-ready", () => {
    expect(on(plan(desired, parked()), "MX", ROOT)).toEqual([
      { kind: "mail-update", id: "mx0", record: GOOGLE_MX, replaces: "." },
    ])
    const waiting = plan(desiredState({ ...INPUT, workspaceReady: false }), parked())
    expect(on(waiting, "MX", ROOT)).toEqual([])
    const pending = waiting.filter((a) => a.kind === "mail-pending")
    expect(pending.map(describe)).toEqual([expect.stringMatching(/pendente.*MX yespack\.com\.br -> smtp\.google\.com/)])
  })

  it("não substitui um MX desconhecido no raiz", () => {
    const current = parked()
    current.dns.push(record("other", "MX", ROOT, "mx.outro.example", 5))
    expect(() => plan(desired, current)).toThrow(/MX.*yespack\.com\.br/)
    expect(() => plan(desiredState({ ...INPUT, workspaceReady: false }), current)).not.toThrow()
  })

  it("troca o SPF -all do raiz pelo do Google sem tocar outros TXT do raiz", () => {
    expect(on(plan(desired, parked()), "TXT", ROOT)).toEqual([
      {
        kind: "mail-update",
        id: "spf",
        record: { type: "TXT", name: ROOT, content: SPF, match: "spf" },
        replaces: "v=spf1 -all",
      },
    ])
  })

  it("troca o DMARC e mantém p=reject", () => {
    const [action] = on(plan(desired, parked()), "TXT", "_dmarc.yespack.com.br")
    expect(action).toMatchObject({ kind: "mail-update", id: "dmarc", record: { content: DMARC } })
    expect(action.record.content).toContain("p=reject")
  })

  it("sem --google-dkim, não cria google._domainkey", () => {
    const names = written(plan(desired, parked())).map((a) => a.record.name)
    expect(names).not.toContain("google._domainkey.yespack.com.br")
  })

  it("com --google-dkim, cria o TXT com o valor sem aspas", () => {
    const next = desiredState({ ...INPUT, googleDkim: '"v=DKIM1; k=rsa; p=AAAA" "BBBB"' })
    expect(on(plan(next, parked()), "TXT", "google._domainkey.yespack.com.br")[0].record.content).toBe(
      "v=DKIM1; k=rsa; p=AAAABBBB"
    )
    expect(() => desiredState({ ...INPUT, googleDkim: "qualquer coisa" })).toThrow(/--google-dkim/)
  })

  it("nunca cria nem altera A/CNAME do raiz e do www", () => {
    const current = parked()
    for (const name of [ROOT, `www.${ROOT}`]) {
      current.dns.push(record(`a-${name}`, "A", name, "198.51.100.1"), record(`c-${name}`, "CNAME", name, "x.example"))
    }
    for (const action of written(plan(desired, current))) {
      if (action.record.name === ROOT) expect(["MX", "TXT"]).toContain(action.record.type)
      expect(action.record.name).not.toBe(`www.${ROOT}`)
      if (action.kind === "mail-update") expect(action.id).not.toMatch(/yespack/)
    }
    for (const forged of [
      { type: "CNAME", name: ROOT },
      { type: "TXT", name: `www.${ROOT}` },
    ] as const) {
      const bad = { ...desired, mail: [{ ...forged, content: "x", match: "exact" as const }] }
      expect(() => plan(bad, empty())).toThrow(/não escreve/)
    }
  })

  it("rodar de novo com tudo certo não planeja nada", () => {
    const current = configured()
    for (const c of current.dns) if (c.type === "TXT") c.content = `"${c.content}"`
    expect(plan(desired, current)).toEqual([])
    expect(plan(desiredState({ ...INPUT, workspaceReady: false }), current)).toEqual([])
  })

  it("dois TXT v=spf1 no raiz → erro pedindo para deixar um só", () => {
    const current = parked()
    current.dns.push(record("spf2", "TXT", ROOT, "v=spf1 include:x.example ~all"))
    expect(() => plan(desired, current)).toThrow(/v=spf1.*yespack\.com\.br.*um só/)
  })

  it("CNAME onde vai um MX ou TXT é conflito", () => {
    for (const name of ["_dmarc.yespack.com.br", "envio.yespack.com.br"]) {
      const current = parked()
      current.dns = current.dns.filter((c) => c.name !== name)
      current.dns.push(record("cname", "CNAME", name, "x.example"))
      expect(() => plan(desired, current)).toThrow(`Há um CNAME em ${name}`)
    }
  })

  // No raiz a Cloudflare achata o CNAME, que convive com MX e TXT.
  it("o CNAME do raiz não impede o MX e o TXT", () => {
    const current = parked()
    current.dns.push(record("root", "CNAME", ROOT, "cname.vercel-dns.com"))
    expect(on(plan(desired, current), "MX", ROOT)).toHaveLength(1)
  })

  it("tira o proxy de um CNAME do DKIM com o destino certo", () => {
    const current = configured()
    const dkim = current.dns.find((c) => c.name === "t1._domainkey.yespack.com.br")!
    dkim.proxied = true
    expect(plan(desired, current)).toEqual([
      { kind: "mail-update", id: dkim.id, record: desired.mail[0], replaces: dkim.content },
    ])
  })

  it("corrige a prioridade de um MX com o conteúdo certo", () => {
    const current = configured()
    const mx = current.dns.find((c) => c.type === "MX" && c.name === "envio.yespack.com.br")!
    mx.priority = 20
    expect(plan(desired, current)).toEqual([
      expect.objectContaining({ kind: "mail-update", id: mx.id, record: expect.objectContaining({ priority: 10 }) }),
    ])
  })

  it("descreve tipo, nome, conteúdo e o que é substituído", () => {
    const text = plan(desired, parked()).map(describe).join("\n")
    expect(text).toContain(`atualizar DNS TXT ${ROOT} -> ${SPF} (no lugar de v=spf1 -all)`)
    expect(text).toContain("criar DNS MX envio.yespack.com.br -> feedback-smtp.us-east-1.amazonses.com (prioridade 10)")
  })
})
