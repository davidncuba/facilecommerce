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

export interface AccessPolicy {
  name: string
  decision: "allow"
  emails: string[]
}

export interface AccessApp {
  name: string
  domain: string
  sessionDuration: string
}

export interface Desired {
  dns: DnsRecord[]
  sslRule: SslRule
  headerRule: HeaderRule
  originCert: { hostnames: string[]; validityDays: number; requestType: "origin-ecc" }
  policy: AccessPolicy
  apps: AccessApp[]
}

export function desiredState({ appIp, accessEmails }: { appIp: string; accessEmails: string[] }): Desired {
  return {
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
    policy: { name: "facilecommerce-emails", decision: "allow", emails: accessEmails },
    apps: [
      { name: "facilecommerce-admin", domain: ADMIN, sessionDuration: "24h" },
      { name: "facilecommerce-homolog", domain: HOMOLOG, sessionDuration: "24h" },
    ],
  }
}
