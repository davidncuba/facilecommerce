import { execFileSync } from "node:child_process"
import {
  AddTagsToResourceCommand,
  GetParameterCommand,
  PutParameterCommand,
  SSMClient,
} from "@aws-sdk/client-ssm"
import { legacyNames, type StoreDeploy } from "@facilecommerce/infra-stores"
import type { Ses } from "./desired"

export const PARAMETERS = {
  apiToken: "/facilecommerce/cloudflare/api-token",
  originAuthSecret: "/facilecommerce/edge/origin-auth-secret",
  accessEmails: "/facilecommerce/config/access-emails",
}

// Onde fica o certificado de origem de uma zona.
export type EdgeParameters = Pick<
  ReturnType<typeof legacyNames>,
  "originCertParameter" | "originKeyParameter" | "originCertHostnamesParameter"
>

export interface Secrets {
  apiToken(): Promise<string>
  accessEmails(): Promise<string>
  originAuthSecret(): Promise<string>
  hasOriginAuthSecret(): Promise<boolean>
  // Verdadeiro só com certificado e chave: um sem o outro não serve.
  hasOriginCert(edge: EdgeParameters): Promise<boolean>
  // null quando o parâmetro não existe (certificado de antes da lista).
  originCertHostnames(edge: EdgeParameters): Promise<string[] | null>
  // Sobrescreve: numa reemissão, o certificado anterior sai do SSM.
  saveOriginCert(edge: EdgeParameters, cert: string, key: string, hostnames: string[]): Promise<void>
  ses(store: StoreDeploy): Promise<Ses>
}

export function ssmSecrets(ssm: SSMClient): Secrets {
  // Sem WithDecryption um SecureString volta cifrado: serve para conferir presença.
  const get = async (name: string, decrypt: boolean) => {
    try {
      const { Parameter } = await ssm.send(new GetParameterCommand({ Name: name, WithDecryption: decrypt }))
      return Parameter?.Value
    } catch (error) {
      if ((error as Error).name === "ParameterNotFound") return undefined
      throw error
    }
  }
  const required = async (name: string) => {
    const value = (await get(name, true))?.trim()
    if (!value) throw new Error(`Falta o parâmetro ${name} no SSM.`)
    return value
  }
  const has = async (name: string) => (await get(name, false)) !== undefined

  const put = async (name: string, value: string) => {
    try {
      await ssm.send(new PutParameterCommand({ Name: name, Value: value, Type: "SecureString", Overwrite: true }))
      await ssm.send(
        new AddTagsToResourceCommand({
          ResourceType: "Parameter",
          ResourceId: name,
          Tags: [{ Key: "project", Value: "facilecommerce" }],
        })
      )
    } catch (error) {
      // Só o nome do erro: a mensagem pode ecoar o valor.
      throw new Error(`Falha ao gravar ${name} no SSM (${(error as Error).name}).`)
    }
  }

  // Gravados pelo CDK (store-stack): não são segredos.
  const dnsValue = async (store: StoreDeploy, suffix: string) => {
    const name = `${legacyNames(store).dnsParameterPrefix}/${suffix}`
    const value = (await get(name, false))?.trim()
    if (!value) {
      throw new Error(`Falta o parâmetro ${name} no SSM. Rode antes o cdk deploy da FacileStore-${store.slug}.`)
    }
    return value
  }

  return {
    ses: async (store) => ({
      dkim: await Promise.all(
        [1, 2, 3].map(async (i) => ({
          name: await dnsValue(store, `ses-dkim-${i}-name`),
          value: await dnsValue(store, `ses-dkim-${i}-value`),
        }))
      ),
      mailFrom: await dnsValue(store, "ses-mail-from"),
      mailFromMx: await dnsValue(store, "ses-mail-from-mx"),
    }),
    apiToken: () => required(PARAMETERS.apiToken),
    accessEmails: () => required(PARAMETERS.accessEmails),
    originAuthSecret: () => required(PARAMETERS.originAuthSecret),
    hasOriginAuthSecret: () => has(PARAMETERS.originAuthSecret),
    hasOriginCert: async (edge) =>
      (await has(edge.originCertParameter)) && (await has(edge.originKeyParameter)),
    originCertHostnames: async (edge) => {
      const value = await get(edge.originCertHostnamesParameter, true)
      if (value === undefined) return null
      return value.split(",").map((host) => host.trim().toLowerCase()).filter(Boolean)
    },
    // Chave, certificado e a lista por último. Uma falha no meio pode deixar no
    // SSM a chave nova com o certificado antigo, que o Caddy não aceita; como a
    // lista continua a antiga, o próximo apply emite outro e acerta o par.
    saveOriginCert: async (edge, cert, key, hostnames) => {
      try {
        await put(edge.originKeyParameter, key)
        await put(edge.originCertParameter, cert)
        await put(edge.originCertHostnamesParameter, hostnames.join(","))
      } catch (error) {
        throw new Error(
          `${(error as Error).message} O certificado e a chave no SSM podem não combinar: ` +
            "rode o apply de novo antes de qualquer deploy."
        )
      }
    },
  }
}

// Chave ECDSA P-256 e CSR. A chave vem pela saída do openssl, sem passar pelo disco.
export function createCsr(commonName: string): { key: string; csr: string } {
  const output = execFileSync(
    "openssl",
    [
      ...["req", "-new", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes"],
      ...["-subj", `/CN=${commonName}`, "-keyout", "-", "-out", "-"],
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
  )
  const block = (label: string) =>
    output.match(new RegExp(`-----BEGIN ${label}-----[\\s\\S]+?-----END ${label}-----\n`))?.[0]
  const key = block("PRIVATE KEY")
  const csr = block("CERTIFICATE REQUEST")
  if (!key || !csr) throw new Error("O openssl não gerou a chave e o CSR.")
  return { key, csr }
}
