import {
  txtValue,
  untouchable,
  type AccessApp,
  type AccessPolicy,
  type Desired,
  type DnsRecord,
  type HeaderRule,
  type MailRecord,
  type SslRule,
} from "./desired"

export interface CurrentRecord {
  id: string
  type: string
  name: string
  content: string
  proxied: boolean
  priority?: number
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
  // Lista gravada na última emissão; null quando o parâmetro não existe.
  originCertHostnames: string[] | null
  access: { otpId: string | null; policies: CurrentPolicy[]; apps: CurrentApp[] }
}

export type Phase = "http_config_settings" | "http_request_late_transform"

type RuleAction =
  | { phase: "http_config_settings"; rule: SslRule }
  | { phase: "http_request_late_transform"; rule: HeaderRule }

export type Action =
  | ({ kind: "origin-cert" } & Desired["originCert"])
  // previous: nomes do certificado que está no SSM, que continua válido.
  | ({ kind: "reissue-origin-cert"; previous: string[] } & Desired["originCert"])
  | { kind: "dns-create"; record: DnsRecord }
  | { kind: "dns-update"; id: string; record: DnsRecord }
  | { kind: "mail-create"; record: MailRecord }
  // replaces: conteúdo que está na zona hoje.
  | { kind: "mail-update"; id: string; record: MailRecord; replaces: string }
  | { kind: "mail-pending"; record: MailRecord }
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

function planDns(zone: string, records: DnsRecord[], current: CurrentRecord[]): Action[] {
  return records.flatMap((record): Action[] => {
    if (untouchable(zone).includes(record.name)) {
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

const mailContent = (type: string, content: string) =>
  type === "TXT" ? txtValue(content) : content === "." ? content : content.replace(/\.$/, "").toLowerCase()

const TAGS = { spf: /^v=spf1(\s|$)/i, dmarc: /^v=DMARC1\s*(;|$)/i }

// O único registro que o desejado substitui; sem nenhum, ele é criado.
function mailTarget(zone: string, record: MailRecord, current: CurrentRecord[]): CurrentRecord | undefined {
  const { type, name, match } = record
  // No raiz, só MX e TXT; no www, nada.
  if (untouchable(zone).includes(name) && !(name === zone && type !== "CNAME")) {
    throw new Error(`Este script não escreve ${type} em ${name}.`)
  }
  // Fora do raiz (onde a Cloudflare o achata), um CNAME não convive com MX nem TXT.
  if (type !== "CNAME" && name !== zone && current.some((c) => c.name === name && c.type === "CNAME")) {
    throw new Error(`Há um CNAME em ${name}, onde vai um ${type}. Apague-o no painel da Cloudflare antes.`)
  }
  const types = type === "CNAME" ? ADDRESS_TYPES : [type]
  let found = current.filter((c) => c.name === name && types.includes(c.type))
  if (match !== "exact") found = found.filter((c) => TAGS[match].test(txtValue(c.content)))
  const [first] = found
  if (found.length > 1 || (first && first.type !== type)) {
    const what = match === "exact" ? type : `TXT ${match === "spf" ? "v=spf1" : "v=DMARC1"}`
    throw new Error(
      `Registro conflitante para o ${what} em ${name}: ${found.map((c) => `${c.type} ${c.content}`).join(", ")}. ` +
        `Deixe um só, ou nenhum, no painel da Cloudflare.`
    )
  }
  return first
}

function sameMail(record: MailRecord, found: CurrentRecord): boolean {
  return (
    mailContent(record.type, found.content) === record.content &&
    (record.priority === undefined || found.priority === record.priority) &&
    (record.type !== "CNAME" || !found.proxied)
  )
}

function planMail(zone: string, records: MailRecord[], current: CurrentRecord[]): Action[] {
  return records.flatMap((record): Action[] => {
    // Pendente não escreve nada, então um conflito ainda não impede o resto.
    if (record.pending) {
      const done = current.some(
        (c) => c.name === record.name && c.type === record.type && sameMail(record, c)
      )
      return done ? [] : [{ kind: "mail-pending", record }]
    }
    const found = mailTarget(zone, record, current)
    if (!found) return [{ kind: "mail-create", record }]
    if (sameMail(record, found)) return []
    // No raiz só sai o MX nulo: outro MX pode estar recebendo e-mail.
    if (
      record.type === "MX" &&
      record.name === zone &&
      ![".", record.content].includes(mailContent("MX", found.content))
    ) {
      throw new Error(
        `Há um MX em ${zone} apontando para ${found.content}. Apague-o no painel da Cloudflare antes.`
      )
    }
    return [{ kind: "mail-update", id: found.id, record, replaces: mailContent(record.type, found.content) }]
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

function planOriginCert(desired: Desired, current: Current): Action[] {
  if (!current.originCertExists) return [{ kind: "origin-cert", ...desired.originCert }]
  // O certificado de antes da lista no SSM cobre só api e admin da zona.
  const previous = current.originCertHostnames ?? [`api.${desired.zone}`, `admin.${desired.zone}`]
  if (sorted(previous) === sorted(desired.originCert.hostnames)) return []
  return [{ kind: "reissue-origin-cert", ...desired.originCert, previous }]
}

// A ordem das ações é a ordem de aplicação: certificado, DNS, regras, Access.
export function plan(desired: Desired, current: Current): Action[] {
  return [
    ...planOriginCert(desired, current),
    ...planDns(desired.zone, desired.dns, current.dns),
    ...planMail(desired.zone, desired.mail, current.dns),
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

function describeMail({ type, name, content, priority }: MailRecord): string {
  return `${type} ${name} -> ${content}${priority === undefined ? "" : ` (prioridade ${priority})`}`
}

export function describe(action: Action): string {
  switch (action.kind) {
    case "origin-cert":
      return `pedir certificado de origem ECDSA para ${action.hostnames.join(", ")} (${action.validityDays} dias) e gravar no SSM`
    case "reissue-origin-cert":
      return (
        `reemitir o certificado de origem ECDSA para ${action.hostnames.join(", ")} (${action.validityDays} dias), ` +
        `no lugar do que cobre ${action.previous.join(", ")}, e regravar no SSM. ` +
        "O antigo continua válido e pode ser revogado no painel da Cloudflare"
      )
    case "dns-create":
      return `criar DNS ${describeRecord(action.record)}`
    case "dns-update":
      return `atualizar DNS ${describeRecord(action.record)}`
    case "mail-create":
      return `criar DNS ${describeMail(action.record)}`
    case "mail-update":
      return `atualizar DNS ${describeMail(action.record)} (no lugar de ${action.replaces})`
    case "mail-pending":
      return `pendente: ${describeMail(action.record)}. Crie o Workspace e rode com --workspace-ready`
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
