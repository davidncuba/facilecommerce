import { legacyNames, type StoreDeploy } from "@facilecommerce/infra-stores"

// A loja publicada no domínio raiz e no www não é deste script.
export const untouchable = (zone: string) => [zone, `www.${zone}`]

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

// O que o cdk deploy da FacileStore-<loja> grava no SSM.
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
  zone: string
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

// A Cloudflare pode devolver o TXT entre aspas, e o admin do Google copiar em pedaços.
export const txtValue = (value: string) => {
  const text = value.replace(/[\r\n]/g, "").trim()
  return /^".*"$/.test(text) ? text.slice(1, -1).replace(/"\s*"/g, "") : text
}

// DKIM, MX e SPF do MAIL FROM de uma loja com e-mail.
function sesRecords(zone: string, ses: Ses): MailRecord[] {
  // O SES devolve o nome completo; um nome relativo ganha a zona.
  const fqdn = (name: string) => {
    const host = hostname(name)
    return host === zone || host.endsWith(`.${zone}`) ? host : `${host}.${zone}`
  }
  const mailFrom = fqdn(ses.mailFrom)
  // No raiz, o SPF do SES tomaria o lugar do SPF do Google.
  if (hostname(ses.mailFrom) !== mailFrom || untouchable(zone).includes(mailFrom)) {
    throw new Error(`O MAIL FROM do SES precisa ser um subdomínio de ${zone}, como envio.${zone}.`)
  }
  const dkim = ses.dkim.map(({ name, value }): MailRecord => {
    const record = fqdn(name)
    if (!record.endsWith(`._domainkey.${zone}`)) {
      throw new Error(`Nome de DKIM do SES inesperado: ${record}.`)
    }
    return { type: "CNAME", name: record, content: hostname(value), match: "exact" }
  })
  return [
    ...dkim,
    { type: "MX", name: mailFrom, content: hostname(ses.mailFromMx), priority: 10, match: "exact" },
    { type: "TXT", name: mailFrom, content: "v=spf1 include:amazonses.com -all", match: "spf" },
  ]
}

// MX e SPF do Google no raiz, DMARC e DKIM do Google: um só por zona.
function rootRecords(zone: string, googleDkim: string | null, workspaceReady: boolean): MailRecord[] {
  const google = googleDkim === null ? null : txtValue(googleDkim)
  if (google !== null && !/^v=DKIM1;.*p=[A-Za-z0-9+/]/.test(google)) {
    throw new Error("O valor de --google-dkim precisa ser o TXT do admin do Workspace (v=DKIM1; k=rsa; p=...).")
  }
  return [
    {
      type: "MX",
      name: zone,
      content: "smtp.google.com",
      priority: 1,
      match: "exact",
      ...(workspaceReady ? {} : { pending: true }),
    },
    { type: "TXT", name: zone, content: "v=spf1 include:_spf.google.com -all", match: "spf" },
    {
      type: "TXT",
      name: `_dmarc.${zone}`,
      content: `v=DMARC1; p=reject; rua=mailto:contato@${zone}`,
      match: "dmarc",
    },
    ...(google === null
      ? []
      : [{ type: "TXT" as const, name: `google._domainkey.${zone}`, content: google, match: "exact" as const }]),
  ]
}

function mailRecords({
  zone,
  stores,
  ses,
  googleDkim,
  workspaceReady,
}: {
  zone: string
  stores: StoreDeploy[]
  ses: Record<string, Ses>
  googleDkim: string | null
  workspaceReady: boolean
}): MailRecord[] {
  const senders = stores.filter((store) => store.features.email)
  if (!senders.length) return []
  const records = [
    ...senders.flatMap((store) => {
      const values = ses[store.slug]
      if (!values) throw new Error(`Faltam os valores do SES da loja ${store.slug}.`)
      return sesRecords(zone, values)
    }),
    ...rootRecords(zone, googleDkim, workspaceReady),
  ]
  // Duas lojas com o mesmo MAIL FROM disputariam o mesmo registro.
  const seen = new Set<string>()
  for (const { type, name, match } of records) {
    const key = `${type} ${name} ${match}`
    if (seen.has(key)) throw new Error(`Duas lojas da zona ${zone} pedem o mesmo registro ${type} em ${name}.`)
    seen.add(key)
  }
  return records
}

const expression = (hosts: string[]) => `(http.host in {${hosts.map((host) => `"${host}"`).join(" ")}})`

export function desiredState({
  zone,
  stores,
  appIp,
  accessEmails,
  ses,
  googleDkim,
  workspaceReady,
}: {
  zone: string
  // As lojas da zona, na ordem de stores/.
  stores: StoreDeploy[]
  appIp: string
  accessEmails: string[]
  // Por slug; só as lojas com e-mail precisam.
  ses: Record<string, Ses>
  googleDkim: string | null
  workspaceReady: boolean
}): Desired {
  if (!stores.length) throw new Error(`Não há nenhuma loja na zona ${zone} em stores/*/deploy.json.`)
  const alien = stores.find((store) => store.zone !== zone)
  if (alien) throw new Error(`A loja ${alien.slug} é da zona ${alien.zone}, não de ${zone}.`)

  const hosts = stores.flatMap((store) => [
    store.domains.api,
    store.domains.admin,
    ...(store.storefront.host ? [store.storefront.host] : []),
  ])
  return {
    zone,
    mail: mailRecords({ zone, stores, ses, googleDkim, workspaceReady }),
    dns: stores.flatMap((store): DnsRecord[] => [
      { type: "A", name: store.domains.api, content: appIp, proxied: true },
      { type: "A", name: store.domains.admin, content: appIp, proxied: true },
      ...(store.storefront.host
        ? [{ type: "CNAME" as const, name: store.storefront.host, content: "cname.vercel-dns.com", proxied: true }]
        : []),
    ]),
    sslRule: {
      ref: "facilecommerce_ssl_strict",
      description: "facilecommerce: SSL Full (strict)",
      expression: expression(hosts),
      ssl: "strict",
    },
    headerRule: {
      ref: "facilecommerce_origin_auth",
      description: "facilecommerce: cabeçalho secreto de origem",
      expression: expression(hosts),
      header: "x-facile-origin-auth",
    },
    // A vitrine fica de fora: quem responde por ela é a Vercel.
    originCert: {
      hostnames: stores.flatMap((store) => [store.domains.api, store.domains.admin]),
      validityDays: 5475,
      requestType: "origin-ecc",
    },
    // As políticas são da conta e valem para todas as lojas.
    policies: [
      { name: EMAILS_POLICY, decision: "allow", emails: accessEmails },
      { name: BYPASS_POLICY, decision: "bypass", emails: [] },
    ],
    apps: stores.flatMap((store): AccessApp[] => {
      const { accessAppPrefix, storefrontAccessApp } = legacyNames(store)
      const admin: AccessApp = {
        name: `${accessAppPrefix}-admin`,
        domain: store.domains.admin,
        sessionDuration: SESSION,
        policy: EMAILS_POLICY,
      }
      const host = store.storefront.host
      if (!host) return [admin]
      return [
        admin,
        { name: storefrontAccessApp, domain: host, sessionDuration: SESSION, policy: EMAILS_POLICY },
        // A Vercel renova o certificado da loja por HTTP-01, que o login barraria.
        // O caminho mais específico vale no lugar do aplicativo do host.
        {
          name: `${storefrontAccessApp}-acme`,
          domain: `${host}/.well-known/acme-challenge`,
          sessionDuration: SESSION,
          policy: BYPASS_POLICY,
        },
      ]
    }),
  }
}
