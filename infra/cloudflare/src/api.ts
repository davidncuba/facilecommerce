import type { Desired } from "./desired"
import type { Current, CurrentRuleset, Phase } from "./plan"

const BASE = "https://api.cloudflare.com/client/v4"

// Os nomes que o painel usa ao criar o token.
export const PERMISSIONS = {
  zone: "Zona > Zone: Read",
  dns: "Zona > DNS: Edit",
  ssl: "Zona > SSL and Certificates: Edit",
  config: "Zona > Config Rules: Edit",
  transform: "Zona > Transform Rules: Edit",
  apps: "Conta > Access: Apps and Policies: Edit",
  idps: "Conta > Access: Identity Providers: Edit",
}

export class CloudflareError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly permission: string
  ) {
    super(message)
  }
}

const missingPermission = (permissions: string[]) =>
  `O token da Cloudflare não tem permissão. Peça no token: ${permissions.join("; ")}.` +
  (permissions.some((p) => p.startsWith("Conta"))
    ? " Confira também se o Zero Trust está ativado na conta."
    : "")

export function createApi(token: string, fetchImpl: typeof fetch = fetch) {
  // Valores que nunca podem sair numa mensagem, mesmo que a Cloudflare os ecoe.
  const secrets = [token]
  const redact = (text: string) => secrets.reduce((out, secret) => out.split(secret).join("***"), text)

  async function request(method: string, path: string, permission: string, body?: unknown) {
    let response: Response
    let payload: any
    try {
      response = await fetchImpl(`${BASE}${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      payload = await response.json()
    } catch {
      // A mensagem original pode trazer o cabeçalho Authorization.
      throw new Error(`Falha de rede ou resposta ilegível da Cloudflare em ${method} ${path}.`)
    }
    if (response.ok && payload?.success !== false) return payload
    if (response.status === 401 || response.status === 403) {
      throw new CloudflareError(missingPermission([permission]), response.status, permission)
    }
    const errors = (payload?.errors ?? []).map((e: any) => `${e.code} ${e.message}`).join("; ")
    throw new CloudflareError(
      redact(`Cloudflare ${response.status} em ${method} ${path}: ${errors}`),
      response.status,
      permission
    )
  }

  return {
    protect: (secret: string) => void secrets.push(secret),
    get: async (path: string, permission: string): Promise<any> => (await request("GET", path, permission)).result,
    async list(path: string, permission: string): Promise<any[]> {
      const items: any[] = []
      for (let page = 1; ; page++) {
        const separator = path.includes("?") ? "&" : "?"
        const payload = await request("GET", `${path}${separator}page=${page}&per_page=50`, permission)
        items.push(...(payload.result ?? []))
        if (page >= (payload.result_info?.total_pages ?? 1)) return items
      }
    },
    send: async (method: "POST" | "PUT" | "PATCH", path: string, permission: string, body: unknown): Promise<any> =>
      (await request(method, path, permission, body)).result,
  }
}

export type Api = ReturnType<typeof createApi>

export interface Zone {
  id: string
  accountId: string
}

export async function findZone(api: Api, name: string): Promise<Zone> {
  const zones = await api.list(`/zones?name=${name}`, PERMISSIONS.zone)
  const zone = zones.find((z) => z.name === name)
  if (!zone?.account?.id) {
    throw new Error(`Zona ${name} não encontrada com este token. Nada foi alterado.`)
  }
  return { id: zone.id, accountId: zone.account.id }
}

export async function verifyToken(api: Api, zone: Zone) {
  // Token de usuário ou token da conta: cada um tem o seu endpoint.
  const result = await api
    .get("/user/tokens/verify", PERMISSIONS.zone)
    .catch(() => api.get(`/accounts/${zone.accountId}/tokens/verify`, PERMISSIONS.zone))
    .catch(() => null)
  if (result?.status !== "active") {
    throw new Error("O token da Cloudflare não é válido ou não está ativo.")
  }
}

export const entrypoint = (zone: Zone, phase: Phase) => `/zones/${zone.id}/rulesets/phases/${phase}/entrypoint`

async function readRuleset(
  api: Api,
  zone: Zone,
  phase: Phase,
  permission: string,
  header?: { name: string; value?: string }
): Promise<CurrentRuleset | null> {
  const ruleset = await api.get(entrypoint(zone, phase), permission).catch((error) => {
    // 404: a fase ainda não tem ruleset.
    if (error instanceof CloudflareError && error.status === 404) return null
    throw error
  })
  if (!ruleset) return null
  return {
    id: ruleset.id,
    rules: (ruleset.rules ?? []).map((rule: any) => {
      const headers = rule.action_parameters?.headers ?? {}
      return {
        id: rule.id,
        ref: rule.ref,
        expression: rule.expression,
        action: rule.action,
        enabled: rule.enabled !== false,
        ssl: rule.action_parameters?.ssl,
        headers: Object.keys(headers),
        // Só o resultado da comparação sai daqui, nunca o valor.
        ...(header?.value === undefined
          ? {}
          : {
              headerValueMatches:
                headers[header.name]?.operation === "set" && headers[header.name]?.value === header.value,
            }),
      }
    }),
  }
}

export async function readCurrent(
  api: Api,
  zone: Zone,
  desired: Desired,
  {
    originSecret,
    originCertExists,
    originCertHostnames,
  }: { originSecret?: string; originCertExists: boolean; originCertHostnames: string[] | null }
): Promise<Current> {
  const access = `/accounts/${zone.accountId}/access`
  const reads = await Promise.allSettled([
    api.list(`/zones/${zone.id}/dns_records`, PERMISSIONS.dns),
    readRuleset(api, zone, "http_config_settings", PERMISSIONS.config),
    readRuleset(api, zone, "http_request_late_transform", PERMISSIONS.transform, {
      name: desired.headerRule.header,
      value: originSecret,
    }),
    api.list(`${access}/identity_providers`, PERMISSIONS.idps),
    api.list(`${access}/policies`, PERMISSIONS.apps),
    api.list(`${access}/apps`, PERMISSIONS.apps),
    // Só confere a permissão: quem decide pedir o certificado é o SSM.
    api.get(`/certificates?zone_id=${zone.id}`, PERMISSIONS.ssl),
  ] as const)

  const failures = reads.flatMap((r) => (r.status === "rejected" ? [r.reason] : []))
  const denied = failures.filter((e) => e instanceof CloudflareError && [401, 403].includes(e.status))
  if (denied.length) throw new Error(missingPermission([...new Set(denied.map((e) => e.permission))]))
  if (failures.length) throw failures[0]

  const [dns, configRuleset, transformRuleset, idps, policies, apps] = reads.map(
    (r) => (r as PromiseFulfilledResult<any>).value
  )
  return {
    dns: dns.map((r: any) => ({
      id: r.id,
      type: r.type,
      name: r.name,
      content: r.content,
      proxied: !!r.proxied,
      priority: r.priority,
    })),
    configRuleset,
    transformRuleset,
    originCertExists,
    originCertHostnames,
    access: {
      otpId: idps.find((idp: any) => idp.type === "onetimepin")?.id ?? null,
      policies: policies.map((p: any) => ({
        id: p.id,
        name: p.name,
        decision: p.decision,
        emails: (p.include ?? []).flatMap((rule: any) => (rule.email ? [rule.email.email] : [])),
        everyone: (p.include ?? []).some((rule: any) => !!rule.everyone),
        hasOtherRules:
          (p.include ?? []).some((rule: any) => !rule.email && !rule.everyone) ||
          !!p.exclude?.length ||
          !!p.require?.length,
      })),
      apps: apps.map((a: any) => ({
        id: a.id,
        name: a.name,
        domain: a.domain,
        type: a.type,
        sessionDuration: a.session_duration,
        allowedIdps: a.allowed_idps ?? [],
        policyIds: (a.policies ?? []).map((p: any) => p.id),
      })),
    },
  }
}
