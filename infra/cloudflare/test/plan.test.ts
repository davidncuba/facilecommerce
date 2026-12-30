import { describe as suite, expect, it } from "vitest"
import { desiredState } from "../src/desired"
import { describe, plan, type Action, type Current } from "../src/plan"

const IP = "203.0.113.10"
const EMAILS = ["dono@example.com", "socio@example.com"]
const desired = desiredState({ appIp: IP, accessEmails: EMAILS })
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
  dns: desired.dns.map((record, i) => ({ id: `dns${i}`, ...record })),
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
    const next = desiredState({ appIp: IP, accessEmails: ["novo@example.com"] })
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
