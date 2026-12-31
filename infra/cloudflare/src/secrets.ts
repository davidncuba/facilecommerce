import { execFileSync } from "node:child_process"
import {
  AddTagsToResourceCommand,
  GetParameterCommand,
  PutParameterCommand,
  SSMClient,
} from "@aws-sdk/client-ssm"
import type { Ses } from "./desired"

export const PARAMETERS = {
  apiToken: "/facilecommerce/cloudflare/api-token",
  originAuthSecret: "/facilecommerce/edge/origin-auth-secret",
  originCert: "/facilecommerce/edge/origin-cert",
  originKey: "/facilecommerce/edge/origin-key",
  accessEmails: "/facilecommerce/config/access-emails",
}

// Gravados pelo CDK (store-stack): não são segredos.
const DNS_PREFIX = "/facilecommerce/dns"

export interface Secrets {
  apiToken(): Promise<string>
  accessEmails(): Promise<string>
  originAuthSecret(): Promise<string>
  hasOriginAuthSecret(): Promise<boolean>
  // Verdadeiro só com certificado e chave: um sem o outro não serve.
  hasOriginCert(): Promise<boolean>
  saveOriginCert(cert: string, key: string): Promise<void>
  ses(): Promise<Ses>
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

  const dnsValue = async (suffix: string) => {
    const name = `${DNS_PREFIX}/${suffix}`
    const value = (await get(name, false))?.trim()
    if (!value) {
      throw new Error(`Falta o parâmetro ${name} no SSM. Rode antes o cdk deploy da FacileStore-yespack.`)
    }
    return value
  }

  return {
    ses: async () => ({
      dkim: await Promise.all(
        [1, 2, 3].map(async (i) => ({
          name: await dnsValue(`ses-dkim-${i}-name`),
          value: await dnsValue(`ses-dkim-${i}-value`),
        }))
      ),
      mailFrom: await dnsValue("ses-mail-from"),
      mailFromMx: await dnsValue("ses-mail-from-mx"),
    }),
    apiToken: () => required(PARAMETERS.apiToken),
    accessEmails: () => required(PARAMETERS.accessEmails),
    originAuthSecret: () => required(PARAMETERS.originAuthSecret),
    hasOriginAuthSecret: () => has(PARAMETERS.originAuthSecret),
    hasOriginCert: async () => (await has(PARAMETERS.originCert)) && (await has(PARAMETERS.originKey)),
    // O certificado por último: se algo falhar no meio, a próxima execução pede outro.
    saveOriginCert: async (cert, key) => {
      await put(PARAMETERS.originKey, key)
      await put(PARAMETERS.originCert, cert)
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
