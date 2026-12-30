import { readFileSync } from "node:fs"
import { join } from "node:path"
import { App, Stack } from "aws-cdk-lib"
import { Template } from "aws-cdk-lib/assertions"
import { describe, expect, it } from "vitest"

import cdkJson from "../cdk.json"
import { SharedStack } from "../lib/shared-stack"
import { StoreStack } from "../lib/store-stack"

const ACCOUNT = "887970540108"
const REGION = "us-east-1"
const BUCKET = `facilecommerce-yespack-files-${ACCOUNT}`
const env = { account: ACCOUNT, region: REGION }

const app = new App({ context: cdkJson.context })
const shared = new SharedStack(app, "FacileShared", { env })
const store = new StoreStack(app, "FacileStore-yespack", {
  env,
  shared,
  slug: "yespack",
})
const template = Template.fromStack(store)
const json = template.toJSON()

type Resource = {
  Type: string
  Properties: any
  DeletionPolicy?: string
  UpdateReplacePolicy?: string
}

const ofType = (stack: Stack, type: string) =>
  Object.values(
    Template.fromStack(stack).toJSON().Resources as Record<string, Resource>
  ).filter((resource) => resource.Type === type)

const only = (type: string) => {
  const found = ofType(store, type)
  expect(found, type).toHaveLength(1)
  return found[0]
}

const list = <T>(value: T | T[]): T[] =>
  Array.isArray(value) ? value : [value]

// Ref e GetAtt do próprio balde viram o ARN e o nome dele.
const render = (value: any): string => {
  if (typeof value === "string") return value
  if (value["Fn::Join"]) {
    const [separator, parts] = value["Fn::Join"]
    return parts.map(render).join(separator)
  }
  if (value["Fn::GetAtt"]?.[1] === "Arn") return `arn:aws:s3:::${BUCKET}`
  if (json.Resources[value.Ref]?.Type === "AWS::S3::Bucket") return BUCKET
  return JSON.stringify(value)
}

describe("balde de arquivos", () => {
  const bucket = () => only("AWS::S3::Bucket")

  it("tem o nome esperado e é mantido ao apagar ou trocar", () => {
    expect(bucket().Properties.BucketName).toBe(BUCKET)
    expect(bucket().DeletionPolicy).toBe("Retain")
    expect(bucket().UpdateReplacePolicy).toBe("Retain")
  })

  it("cifra com chave gerenciada pelo S3", () => {
    expect(
      bucket().Properties.BucketEncryption.ServerSideEncryptionConfiguration
    ).toEqual([
      { ServerSideEncryptionByDefault: { SSEAlgorithm: "AES256" } },
    ])
  })

  it("aceita política pública, mas nenhuma ACL", () => {
    expect(bucket().Properties.PublicAccessBlockConfiguration).toEqual({
      BlockPublicAcls: true,
      IgnorePublicAcls: true,
      BlockPublicPolicy: false,
      RestrictPublicBuckets: false,
    })
    expect(bucket().Properties.OwnershipControls).toEqual({
      Rules: [{ ObjectOwnership: "BucketOwnerEnforced" }],
    })
  })

  it("libera só a leitura de objetos ao público", () => {
    const statements = only("AWS::S3::BucketPolicy").Properties.PolicyDocument
      .Statement
    expect(statements).toHaveLength(1)
    const [statement] = statements
    expect(statement.Effect).toBe("Allow")
    expect(statement.Principal).toEqual({ AWS: "*" })
    expect(list(statement.Action)).toEqual(["s3:GetObject"])
    expect(list(statement.Resource).map(render)).toEqual([
      `arn:aws:s3:::${BUCKET}/*`,
    ])
  })

  it("aceita GET da loja e do admin", () => {
    const rules = bucket().Properties.CorsConfiguration.CorsRules
    expect(rules).toHaveLength(1)
    expect(rules[0].AllowedMethods).toEqual(["GET"])
    expect(rules[0].AllowedOrigins).toEqual([
      "https://homolog.yespack.com.br",
      "https://admin.yespack.com.br",
    ])
  })
})

describe("configuração no SSM", () => {
  it("publica o nome e o endereço do balde", () => {
    const parameters = Object.fromEntries(
      ofType(store, "AWS::SSM::Parameter").map(({ Properties }) => {
        expect(Properties.Type).toBe("String")
        return [Properties.Name, render(Properties.Value)]
      })
    )
    expect(parameters).toEqual({
      "/facilecommerce/yespack/S3_FILE_BUCKET": BUCKET,
      "/facilecommerce/yespack/S3_FILE_URL": `https://${BUCKET}.s3.us-east-1.amazonaws.com`,
    })
  })
})

describe("permissão do servidor", () => {
  it("lê, grava e apaga objetos só nesse balde", () => {
    const policy = only("AWS::IAM::Policy")
    expect(policy.Properties.Roles).toHaveLength(1)
    const statements = policy.Properties.PolicyDocument.Statement
    expect(statements).toHaveLength(1)
    expect(list(statements[0].Action).sort()).toEqual([
      "s3:DeleteObject",
      "s3:GetObject",
      "s3:PutObject",
    ])
    expect(list(statements[0].Resource).map(render)).toEqual([
      `arn:aws:s3:::${BUCKET}/*`,
    ])
  })

  it("não cria Lambda nem recurso customizado", () => {
    const types = Object.values(json.Resources as Record<string, Resource>).map(
      (resource) => resource.Type
    )
    expect(types.filter((type) => /Lambda|Custom/.test(type))).toEqual([])
  })
})

describe("política do usuário de deploy", () => {
  const policy = JSON.parse(
    readFileSync(
      join(__dirname, "../../iam/facilecommerce-deploy-policy.json"),
      "utf8"
    )
  )
  const statements = (policy.Statement as any[]).map((statement) => ({
    effect: statement.Effect as string,
    actions: list<string>(statement.Action),
    resources: list<string>(statement.Resource),
    condition: statement.Condition,
  }))
  const granting = (action: string) =>
    statements.filter((statement) => statement.actions.includes(action))
  const instance = `arn:aws:ec2:${REGION}:${ACCOUNT}:instance/*`
  const documents = [
    `arn:aws:ssm:${REGION}::document/AWS-RunShellScript`,
    `arn:aws:ssm:${REGION}::document/AWS-StartInteractiveCommand`,
  ]

  it("só assume os papéis do bootstrap do CDK", () => {
    expect(granting("sts:AssumeRole").flatMap((s) => s.resources)).toEqual([
      `arn:aws:iam::${ACCOUNT}:role/cdk-hnb659fds-*`,
    ])
  })

  it("lê os parâmetros do projeto", () => {
    expect(granting("ssm:GetParameter").flatMap((s) => s.resources)).toEqual([
      `arn:aws:ssm:${REGION}:${ACCOUNT}:parameter/facilecommerce/*`,
    ])
  })

  it.each(["ssm:StartSession", "ssm:SendCommand"])(
    "%s só na instância marcada e nos dois documentos",
    (action) => {
      const found = granting(action)
      expect(found.flatMap((s) => s.resources).sort()).toEqual(
        [instance, ...documents].sort()
      )
      expect(
        found.find((s) => s.resources.includes(instance))!.condition
      ).toEqual({
        StringEquals: { "ssm:resourceTag/facilecommerce:role": "app" },
      })
    }
  )

  it.each(["logs:FilterLogEvents", "logs:GetLogEvents"])(
    "%s só nos logs do projeto",
    (action) => {
      expect(granting(action).flatMap((s) => s.resources)).toEqual([
        `arn:aws:logs:${REGION}:${ACCOUNT}:log-group:/facilecommerce/*`,
      ])
    }
  )

  it("não tem curinga total", () => {
    for (const statement of statements) {
      expect(statement.effect).toBe("Allow")
      expect(statement.actions).not.toContain("*")
      expect(statement.actions).not.toContain("*:*")
      expect(statement.resources).not.toContain("*")
    }
    expect(JSON.stringify(policy)).not.toContain("*:*")
  })
})
