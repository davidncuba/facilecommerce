export const ZONE = "yespack.com.br"
// A loja publicada no domínio raiz e no www não é deste script.
export const UNTOUCHABLE = [ZONE, `www.${ZONE}`]

const API = `api.${ZONE}`
const ADMIN = `admin.${ZONE}`
const HOMOLOG = `homolog.${ZONE}`

const HOSTS_EXPRESSION = `(http.host in {${[API, ADMIN, HOMOLOG].map((host) => `"${host}"`).join(" ")}})`

export interface DnsRecord {
  type: "A" | "CNAME"
  name: string
  content: string
  proxied: boolean
}

// Registro de e-mail, sempre só DNS. "exact" compara o registro do nome e tipo;
// "spf" e "dmarc" trocam só o TXT daquele assunto e deixam os outros TXT.
export interface MailRecord {
  type: "MX" | "TXT" | "CNAME"
  name: string
  content: string
  priority?: number
  match: "exact" | "spf" | "dmarc"
  // Aparece no plano, mas ainda não é aplicado (MX do Google sem --workspace-ready).
  pending?: boolean
}

// O que o cdk deploy da FacileStore-yespack grava no SSM.
export interface Ses {
  dkim: { name: string; value: string }[]
  mailFrom: string
  mailFromMx: string
}

export interface SslRule {
  ref: string
  description: string
  expression: string
  ssl: "strict"
}

// Sem o valor do cabeçalho: o segredo só entra na chamada de escrita.
export interface HeaderRule {
  ref: string
  description: string
  expression: string
  header: string
}

// "allow" entra pelos e-mails; "bypass" libera todos, sem login.
export interface AccessPolicy {
  name: string
  decision: "allow" | "bypass"
  emails: string[]
}

export interface AccessApp {
  name: string
  domain: string
  sessionDuration: string
  // Nome de uma das políticas.
  policy: string
}

export interface Desired {
  dns: DnsRecord[]
  mail: MailRecord[]
  sslRule: SslRule
  headerRule: HeaderRule
  originCert: { hostnames: string[]; validityDays: number; requestType: "origin-ecc" }
  policies: AccessPolicy[]
  apps: AccessApp[]
}

const EMAILS_POLICY = "facilecommerce-emails"
const BYPASS_POLICY = "facilecommerce-acme-bypass"
const SESSION = "24h"

const hostname = (value: string) => value.trim().replace(/\.+$/, "").toLowerCase()

// O SES devolve o nome completo; um nome relativo ganha a zona.
const fqdn = (name: string) => {
  const host = hostname(name)
  return host === ZONE || host.endsWith(`.${ZONE}`) ? host : `${host}.${ZONE}`
}

// A Cloudflare pode devolver o TXT entre aspas, e o admin do Google copiar em pedaços.
export const txtValue = (value: string) => {
  const text = value.replace(/[\r\n]/g, "").trim()
  return /^".*"$/.test(text) ? text.slice(1, -1).replace(/"\s*"/g, "") : text
}

function mailRecords({
  ses,
  googleDkim,
  workspaceReady,
}: {
  ses: Ses
  googleDkim: string | null
  workspaceReady: boolean
}): MailRecord[] {
  const mailFrom = fqdn(ses.mailFrom)
  // No raiz, o SPF do SES tomaria o lugar do SPF do Google.
  if (hostname(ses.mailFrom) !== mailFrom || UNTOUCHABLE.includes(mailFrom)) {
    throw new Error(`O MAIL FROM do SES precisa ser um subdomínio de ${ZONE}, como envio.${ZONE}.`)
  }
  const dkim = ses.dkim.map(({ name, value }): MailRecord => {
    const record = fqdn(name)
    if (!record.endsWith(`._domainkey.${ZONE}`)) {
      throw new Error(`Nome de DKIM do SES inesperado: ${record}.`)
    }
    return { type: "CNAME", name: record, content: hostname(value), match: "exact" }
  })
  const google = googleDkim === null ? null : txtValue(googleDkim)
  if (google !== null && !/^v=DKIM1;.*p=[A-Za-z0-9+/]/.test(google)) {
    throw new Error("O valor de --google-dkim precisa ser o TXT do admin do Workspace (v=DKIM1; k=rsa; p=...).")
  }
  return [
    ...dkim,
    { type: "MX", name: mailFrom, content: hostname(ses.mailFromMx), priority: 10, match: "exact" },
    { type: "TXT", name: mailFrom, content: "v=spf1 include:amazonses.com -all", match: "spf" },
    {
      type: "MX",
      name: ZONE,
      content: "smtp.google.com",
      priority: 1,
      match: "exact",
      ...(workspaceReady ? {} : { pending: true }),
    },
    { type: "TXT", name: ZONE, content: "v=spf1 include:_spf.google.com -all", match: "spf" },
    {
      type: "TXT",
      name: `_dmarc.${ZONE}`,
      content: `v=DMARC1; p=reject; rua=mailto:contato@${ZONE}`,
      match: "dmarc",
    },
    ...(google === null
      ? []
      : [{ type: "TXT" as const, name: `google._domainkey.${ZONE}`, content: google, match: "exact" as const }]),
  ]
}

export function desiredState({
  appIp,
  accessEmails,
  ...mail
}: {
  appIp: string
  accessEmails: string[]
  ses: Ses
  googleDkim: string | null
  workspaceReady: boolean
}): Desired {
  return {
    mail: mailRecords(mail),
    dns: [
      { type: "A", name: API, content: appIp, proxied: true },
      { type: "A", name: ADMIN, content: appIp, proxied: true },
      { type: "CNAME", name: HOMOLOG, content: "cname.vercel-dns.com", proxied: true },
    ],
    sslRule: {
      ref: "facilecommerce_ssl_strict",
      description: "facilecommerce: SSL Full (strict)",
      expression: HOSTS_EXPRESSION,
      ssl: "strict",
    },
    headerRule: {
      ref: "facilecommerce_origin_auth",
      description: "facilecommerce: cabeçalho secreto de origem",
      expression: HOSTS_EXPRESSION,
      header: "x-facile-origin-auth",
    },
    // homolog fica de fora: quem responde por ele é a Vercel.
    originCert: { hostnames: [API, ADMIN], validityDays: 5475, requestType: "origin-ecc" },
    policies: [
      { name: EMAILS_POLICY, decision: "allow", emails: accessEmails },
      { name: BYPASS_POLICY, decision: "bypass", emails: [] },
    ],
    apps: [
      { name: "facilecommerce-admin", domain: ADMIN, sessionDuration: SESSION, policy: EMAILS_POLICY },
      { name: "facilecommerce-homolog", domain: HOMOLOG, sessionDuration: SESSION, policy: EMAILS_POLICY },
      // A Vercel renova o certificado da loja por HTTP-01, que o login barraria.
      // O caminho mais específico vale no lugar do aplicativo do host.
      {
        name: "facilecommerce-homolog-acme",
        domain: `${HOMOLOG}/.well-known/acme-challenge`,
        sessionDuration: SESSION,
        policy: BYPASS_POLICY,
      },
    ],
  }
}
