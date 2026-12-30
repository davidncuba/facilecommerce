import {
  UNTOUCHABLE,
  type AccessApp,
  type AccessPolicy,
  type Desired,
  type DnsRecord,
  type HeaderRule,
  type SslRule,
} from "./desired"

export interface CurrentRecord {
  id: string
  type: string
  name: string
  content: string
  proxied: boolean
}

export interface CurrentRule {
  id: string
  ref: string
  expression: string
  action: string
  enabled: boolean
  ssl?: string
  headers: string[]
  // Ausente quando o segredo não foi lido (simulação).
  headerValueMatches?: boolean
}

export interface CurrentRuleset {
  id: string
  rules: CurrentRule[]
}

export interface CurrentPolicy {
  id: string
  name: string
  decision: string
  emails: string[]
  everyone: boolean
  // Qualquer include que não seja e-mail ou "todos", exclude ou require.
  hasOtherRules: boolean
}

export interface CurrentApp {
  id: string
  name: string
  domain: string
  type: string
  sessionDuration: string
  allowedIdps: string[]
  policyIds: string[]
}

export interface Current {
  dns: CurrentRecord[]
  configRuleset: CurrentRuleset | null
  transformRuleset: CurrentRuleset | null
  originCertExists: boolean
  access: { otpId: string | null; policies: CurrentPolicy[]; apps: CurrentApp[] }
}

export type Phase = "http_config_settings" | "http_request_late_transform"

type RuleAction =
  | { phase: "http_config_settings"; rule: SslRule }
  | { phase: "http_request_late_transform"; rule: HeaderRule }

export type Action =
  | ({ kind: "origin-cert" } & Desired["originCert"])
  | { kind: "dns-create"; record: DnsRecord }
  | { kind: "dns-update"; id: string; record: DnsRecord }
  | ({ kind: "ruleset-create" } & RuleAction)
  | ({ kind: "rule-add"; rulesetId: string } & RuleAction)
  | ({ kind: "rule-update"; rulesetId: string; ruleId: string } & RuleAction)
  | { kind: "otp-create" }
  | { kind: "policy-create"; policy: AccessPolicy }
  | { kind: "policy-update"; id: string; policy: AccessPolicy }
  | { kind: "app-create"; app: AccessApp }
  // replaces: nome do aplicativo alheio, achado só pelo domínio.
  | { kind: "app-update"; id: string; app: AccessApp; replaces?: string }

const ADDRESS_TYPES = ["A", "AAAA", "CNAME"]

function planDns(records: DnsRecord[], current: CurrentRecord[]): Action[] {
  return records.flatMap((record): Action[] => {
    if (UNTOUCHABLE.includes(record.name)) {
      throw new Error(`Este script não escreve em ${record.name}.`)
    }
    const found = current.filter((c) => c.name === record.name && ADDRESS_TYPES.includes(c.type))
    if (found.length === 0) return [{ kind: "dns-create", record }]
    const [first] = found
    if (found.length > 1 || first.type !== record.type) {
      throw new Error(
        `Registro conflitante em ${record.name} (${found.map((c) => c.type).join(", ")}). ` +
          `Deixe só um registro ${record.type}, ou nenhum, no painel da Cloudflare.`
      )
    }
    if (first.content === record.content && first.proxied === record.proxied) return []
    return [{ kind: "dns-update", id: first.id, record }]
  })
}

function planRule(
  desired: RuleAction,
  ruleset: CurrentRuleset | null,
  matches: (rule: CurrentRule) => boolean
): Action[] {
  if (!ruleset) return [{ kind: "ruleset-create", ...desired }]
  const found = ruleset.rules.find((rule) => rule.ref === desired.rule.ref)
  if (!found) return [{ kind: "rule-add", rulesetId: ruleset.id, ...desired }]
  if (found.enabled && found.expression === desired.rule.expression && matches(found)) return []
  return [{ kind: "rule-update", rulesetId: ruleset.id, ruleId: found.id, ...desired }]
}

const sorted = (values: string[]) => JSON.stringify([...values].map((v) => v.toLowerCase()).sort())

export const isBypass = (desired: Desired, app: AccessApp) =>
  desired.policies.some((p) => p.name === app.policy && p.decision === "bypass")

function planAccess(desired: Desired, current: Current["access"]): Action[] {
  const actions: Action[] = []
  if (!current.otpId) actions.push({ kind: "otp-create" })

  // Ids das políticas que já existem.
  const policyIds = new Map<string, string>()
  for (const wanted of desired.policies) {
    const found = current.policies.find((p) => p.name === wanted.name)
    if (!found) {
      actions.push({ kind: "policy-create", policy: wanted })
      continue
    }
    policyIds.set(wanted.name, found.id)
    if (
      found.decision !== wanted.decision ||
      found.hasOtherRules ||
      found.everyone !== (wanted.decision === "bypass") ||
      sorted(found.emails) !== sorted(wanted.emails)
    ) {
      actions.push({ kind: "policy-update", id: found.id, policy: wanted })
    }
  }

  // Sem provedor ou política ainda não há id: o aplicativo precisa ser gravado.
  const idps = current.otpId ? [current.otpId] : null
  for (const app of desired.apps) {
    const found =
      current.apps.find((a) => a.name === app.name) ?? current.apps.find((a) => a.domain === app.domain)
    if (!found) {
      actions.push({ kind: "app-create", app })
      continue
    }
    const policyId = policyIds.get(app.policy)
    const same =
      found.name === app.name &&
      found.domain === app.domain &&
      found.type === "self_hosted" &&
      found.sessionDuration === app.sessionDuration &&
      // Um aplicativo de bypass não tem login.
      (isBypass(desired, app) || (idps !== null && sorted(found.allowedIdps) === sorted(idps))) &&
      policyId !== undefined &&
      sorted(found.policyIds) === sorted([policyId])
    if (same) continue
    actions.push({
      kind: "app-update",
      id: found.id,
      app,
      ...(found.name === app.name ? {} : { replaces: found.name }),
    })
  }
  return actions
}

// A ordem das ações é a ordem de aplicação: certificado, DNS, regras, Access.
export function plan(desired: Desired, current: Current): Action[] {
  return [
    ...(current.originCertExists ? [] : [{ kind: "origin-cert" as const, ...desired.originCert }]),
    ...planDns(desired.dns, current.dns),
    ...planRule(
      { phase: "http_config_settings", rule: desired.sslRule },
      current.configRuleset,
      (rule) => rule.action === "set_config" && rule.ssl === desired.sslRule.ssl
    ),
    ...planRule(
      { phase: "http_request_late_transform", rule: desired.headerRule },
      current.transformRuleset,
      (rule) =>
        rule.action === "rewrite" &&
        rule.headers.includes(desired.headerRule.header) &&
        rule.headerValueMatches !== false
    ),
    ...planAccess(desired, current.access),
  ]
}

function describeRule(action: RuleAction): string {
  return action.phase === "http_config_settings"
    ? `regra de configuração SSL ${action.rule.ssl} em ${action.rule.expression}`
    : `regra de cabeçalho ${action.rule.header} (valor do SSM, omitido) em ${action.rule.expression}`
}

function describePolicy({ name, decision, emails }: AccessPolicy): string {
  const who = decision === "bypass" ? "todos, sem login" : `${emails.length} e-mail(s) do SSM`
  return `${name} (${decision}, ${who})`
}

function describeApp(app: AccessApp): string {
  return `${app.name} (${app.domain}, sessão de ${app.sessionDuration})`
}

function describeRecord(record: DnsRecord): string {
  return `${record.type} ${record.name} -> ${record.content}${record.proxied ? " (proxied)" : ""}`
}

export function describe(action: Action): string {
  switch (action.kind) {
    case "origin-cert":
      return `pedir certificado de origem ECDSA para ${action.hostnames.join(", ")} (${action.validityDays} dias) e gravar no SSM`
    case "dns-create":
      return `criar DNS ${describeRecord(action.record)}`
    case "dns-update":
      return `atualizar DNS ${describeRecord(action.record)}`
    case "ruleset-create":
    case "rule-add":
      return `criar ${describeRule(action)}`
    case "rule-update":
      return `atualizar ${describeRule(action)}`
    case "otp-create":
      return "ativar o login por código de uso único (OTP) no Access"
    case "policy-create":
      return `criar a política ${describePolicy(action.policy)}`
    case "policy-update":
      return `atualizar a política ${describePolicy(action.policy)}`
    case "app-create":
      return `criar o aplicativo ${describeApp(action.app)}`
    case "app-update":
      return action.replaces === undefined
        ? `atualizar o aplicativo ${describeApp(action.app)}`
        : `substituir o aplicativo existente ${action.replaces} por ${describeApp(action.app)}`
  }
}
