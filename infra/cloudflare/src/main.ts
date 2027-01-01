import { isIPv4 } from "node:net"
import { fileURLToPath, pathToFileURL } from "node:url"
import { legacyNames, loadStores, storesInZone, type StoreDeploy } from "@facilecommerce/infra-stores"
import { CloudFormationClient, DescribeStacksCommand } from "@aws-sdk/client-cloudformation"
import { SSMClient } from "@aws-sdk/client-ssm"
import { fromIni } from "@aws-sdk/credential-providers"
import { createApi, entrypoint, findZone, PERMISSIONS, readCurrent, verifyToken, type Api, type Zone } from "./api"
import { desiredState, type AccessPolicy, type Desired, type MailRecord } from "./desired"
import { describe, isBypass, plan, type Action } from "./plan"
import { createCsr, PARAMETERS, ssmSecrets, type EdgeParameters, type Secrets } from "./secrets"

export interface Deps {
  apply: boolean
  zone: string
  // Todas as lojas de stores/; valem só as da zona.
  stores: StoreDeploy[]
  // O Workspace existe: o MX do Google pode entrar.
  workspaceReady: boolean
  googleDkim: string | null
  secrets: Secrets
  appIp(): Promise<string>
  fetch: typeof fetch
  createCsr: typeof createCsr
  log(line: string): void
}

interface Context {
  api: Api
  zone: Zone
  secrets: Secrets
  edge: EdgeParameters
  originSecret: string
  createCsr: typeof createCsr
  desired: Desired
  // Preenchidos pelas ações de criação, usados pelos aplicativos.
  otpId: string | null
  policyIds: Map<string, string>
}

const policyBody = (policy: AccessPolicy) => ({
  name: policy.name,
  decision: policy.decision,
  include:
    policy.decision === "bypass" ? [{ everyone: {} }] : policy.emails.map((email) => ({ email: { email } })),
  exclude: [],
  require: [],
})

// A API recusa proxied em MX e TXT.
const mailBody = ({ type, name, content, priority }: MailRecord) => ({
  type,
  name,
  content,
  ...(priority === undefined ? {} : { priority }),
  ...(type === "CNAME" ? { proxied: false } : {}),
})

async function applyAction(action: Action, ctx: Context) {
  const { api, zone } = ctx
  const access = `/accounts/${zone.accountId}/access`
  switch (action.kind) {
    // Reemitir é pedir outro e sobrescrever no SSM: o antigo não é revogado aqui.
    case "origin-cert":
    case "reissue-origin-cert": {
      const { key, csr } = ctx.createCsr(action.hostnames[0])
      const result = await api.send("POST", "/certificates", PERMISSIONS.ssl, {
        csr,
        hostnames: action.hostnames,
        request_type: action.requestType,
        requested_validity: action.validityDays,
      })
      await ctx.secrets.saveOriginCert(ctx.edge, result.certificate, key, action.hostnames)
      return
    }
    case "dns-create":
      await api.send("POST", `/zones/${zone.id}/dns_records`, PERMISSIONS.dns, action.record)
      return
    case "dns-update":
      await api.send("PATCH", `/zones/${zone.id}/dns_records/${action.id}`, PERMISSIONS.dns, action.record)
      return
    case "mail-create":
      await api.send("POST", `/zones/${zone.id}/dns_records`, PERMISSIONS.dns, mailBody(action.record))
      return
    case "mail-update":
      await api.send("PATCH", `/zones/${zone.id}/dns_records/${action.id}`, PERMISSIONS.dns, mailBody(action.record))
      return
    case "mail-pending":
      return
    case "ruleset-create":
    case "rule-add":
    case "rule-update": {
      const permission = action.phase === "http_config_settings" ? PERMISSIONS.config : PERMISSIONS.transform
      const rule = {
        ref: action.rule.ref,
        description: action.rule.description,
        expression: action.rule.expression,
        enabled: true,
        ...(action.phase === "http_config_settings"
          ? { action: "set_config", action_parameters: { ssl: action.rule.ssl } }
          : {
              action: "rewrite",
              action_parameters: {
                headers: { [action.rule.header]: { operation: "set", value: ctx.originSecret } },
              },
            }),
      }
      // O PUT do entrypoint troca todas as regras: só quando a fase está vazia.
      if (action.kind === "ruleset-create") {
        await api.send("PUT", entrypoint(zone, action.phase), permission, { rules: [rule] })
        return
      }
      const rules = `/zones/${zone.id}/rulesets/${action.rulesetId}/rules`
      if (action.kind === "rule-add") await api.send("POST", rules, permission, rule)
      else await api.send("PATCH", `${rules}/${action.ruleId}`, permission, rule)
      return
    }
    case "otp-create": {
      const result = await api.send("POST", `${access}/identity_providers`, PERMISSIONS.idps, {
        name: "Código por e-mail",
        type: "onetimepin",
        config: {},
      })
      ctx.otpId = result.id
      return
    }
    case "policy-create": {
      const result = await api.send("POST", `${access}/policies`, PERMISSIONS.apps, policyBody(action.policy))
      ctx.policyIds.set(action.policy.name, result.id)
      return
    }
    case "policy-update":
      await api.send("PUT", `${access}/policies/${action.id}`, PERMISSIONS.apps, policyBody(action.policy))
      return
    case "app-create":
    case "app-update": {
      const body = {
        name: action.app.name,
        domain: action.app.domain,
        type: "self_hosted",
        session_duration: action.app.sessionDuration,
        ...(isBypass(ctx.desired, action.app) ? {} : { allowed_idps: [ctx.otpId] }),
        policies: [{ id: ctx.policyIds.get(action.app.policy), precedence: 1 }],
      }
      if (action.kind === "app-create") await api.send("POST", `${access}/apps`, PERMISSIONS.apps, body)
      else await api.send("PUT", `${access}/apps/${action.id}`, PERMISSIONS.apps, body)
      return
    }
  }
}

function parseEmails(list: string): string[] {
  const emails = [...new Set(list.split(",").map((email) => email.trim().toLowerCase()).filter(Boolean))]
  if (!emails.length || emails.some((email) => !/^[^\s@]+@[^\s@]+$/.test(email))) {
    throw new Error(`${PARAMETERS.accessEmails} precisa ser uma lista de e-mails separados por vírgula.`)
  }
  return emails
}

export async function run(deps: Deps) {
  const { apply, zone: zoneName, workspaceReady, googleDkim, secrets, appIp, fetch, createCsr, log } = deps
  // Antes de qualquer leitura: uma zona errada não chega à Cloudflare nem ao SSM.
  const stores = storesInZone(deps.stores, zoneName)
  if (!stores.length) throw new Error(`Não há nenhuma loja na zona ${zoneName} em stores/*/deploy.json.`)
  // O certificado é da zona: qualquer loja dela dá os mesmos parâmetros.
  const edge = legacyNames(stores[0])

  const ip = await appIp()
  if (!isIPv4(ip)) throw new Error("O output AppPublicIp da FacileShared não é um IPv4.")
  const accessEmails = parseEmails(await secrets.accessEmails())
  const ses: Record<string, Awaited<ReturnType<Secrets["ses"]>>> = {}
  for (const store of stores) if (store.features.email) ses[store.slug] = await secrets.ses(store)
  const desired = desiredState({ zone: zoneName, stores, appIp: ip, accessEmails, ses, googleDkim, workspaceReady })

  const hasOriginSecret = await secrets.hasOriginAuthSecret()
  if (apply && !hasOriginSecret) {
    throw new Error(`Falta o parâmetro ${PARAMETERS.originAuthSecret}. Rode infra/scripts/init-secrets.sh.`)
  }
  // Na simulação o segredo não é lido.
  const originSecret = apply ? await secrets.originAuthSecret() : undefined

  const api = createApi(await secrets.apiToken(), fetch)
  if (originSecret) api.protect(originSecret)
  const zone = await findZone(api, zoneName)
  await verifyToken(api, zone)
  const originCertExists = await secrets.hasOriginCert(edge)
  const current = await readCurrent(api, zone, desired, {
    originSecret,
    originCertExists,
    originCertHostnames: originCertExists ? await secrets.originCertHostnames(edge) : null,
  })
  const actions = plan(desired, current)

  if (!apply) {
    log("Simulação: nada será alterado. Use apply para aplicar.")
    if (!hasOriginSecret) log(`Aviso: falta ${PARAMETERS.originAuthSecret}. Rode infra/scripts/init-secrets.sh.`)
    else if (current.transformRuleset) log("O valor do cabeçalho de origem não é conferido na simulação.")
  }
  if (!actions.length) return log("Nada a fazer.")

  const ctx: Context = {
    api,
    zone,
    secrets,
    edge,
    originSecret: originSecret ?? "",
    createCsr,
    desired,
    otpId: current.access.otpId,
    policyIds: new Map(current.access.policies.map((p) => [p.name, p.id])),
  }
  for (const action of actions) {
    log(`- ${describe(action)}`)
    if (apply) await applyAction(action, ctx)
  }
  if (apply && actions.some((action) => action.kind !== "mail-pending")) log("Aplicado.")
  if (apply && actions.some((action) => action.kind === "reissue-origin-cert")) {
    log(
      "O certificado de origem anterior continua válido: revogue-o no painel da Cloudflare " +
        "(SSL/TLS > Origin Server) depois do próximo deploy, que leva o novo para o Caddy."
    )
  }
}

const PROFILE = "facilecommerce"
const REGION = "us-east-1"

const DEFAULT_ZONE = "yespack.com.br"
// infra/cloudflare/src -> raiz do repositório.
const STORES_DIR = fileURLToPath(new URL("../../../stores", import.meta.url))

const USAGE =
  'Uso: tsx src/main.ts [--apply] [--zone yespack.com.br] [--workspace-ready] [--google-dkim "v=DKIM1; k=rsa; p=..."]'

export function parseArgs(args: string[]) {
  const options = { apply: false, workspaceReady: false, googleDkim: null as string | null, zone: DEFAULT_ZONE }
  const value = (i: number) => args[i + 1] && !args[i + 1].startsWith("--")
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--apply") options.apply = true
    else if (args[i] === "--workspace-ready") options.workspaceReady = true
    else if (args[i] === "--google-dkim" && value(i)) options.googleDkim = args[++i]
    else if (args[i] === "--zone" && value(i)) options.zone = args[++i].trim().toLowerCase()
    else throw new Error(USAGE)
  }
  return options
}

async function cli(args: string[]) {
  const options = parseArgs(args)
  const stores = loadStores(STORES_DIR)
  // As credenciais padrão desta máquina são de outro projeto.
  if (process.env.AWS_PROFILE !== PROFILE) throw new Error(`Rode com AWS_PROFILE=${PROFILE}.`)
  const aws = { region: REGION, credentials: fromIni({ profile: PROFILE }) }

  await run({
    ...options,
    stores,
    secrets: ssmSecrets(new SSMClient(aws)),
    appIp: async () => {
      const { Stacks } = await new CloudFormationClient(aws).send(
        new DescribeStacksCommand({ StackName: "FacileShared" })
      )
      const output = Stacks?.[0]?.Outputs?.find((o) => o.OutputKey === "AppPublicIp")?.OutputValue
      if (!output) throw new Error("A stack FacileShared não tem o output AppPublicIp.")
      return output
    },
    fetch,
    createCsr,
    log: (line) => console.log(line),
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  cli(process.argv.slice(2)).catch((error: Error) => {
    // Só a mensagem: o objeto do erro pode carregar a requisição.
    console.error(`Erro: ${error.message}`)
    process.exitCode = 1
  })
}
