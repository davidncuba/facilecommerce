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

  const statements = () =>
    only("AWS::S3::BucketPolicy").Properties.PolicyDocument.Statement as any[]

  it("libera só a leitura de objetos ao público", () => {
    const allowed = statements().filter((s) => s.Effect === "Allow")
    expect(allowed).toHaveLength(1)
    const [statement] = allowed
    expect(statement.Principal).toEqual({ AWS: "*" })
    expect(list(statement.Action)).toEqual(["s3:GetObject"])
    expect(list(statement.Resource).map(render)).toEqual([
      `arn:aws:s3:::${BUCKET}/*`,
    ])
  })

  // As exportações do admin têm dados pessoais e saem por URL assinada.
  it("nega a leitura das exportações a quem é de fora da conta", () => {
    const denied = statements().filter((s) => s.Effect === "Deny")
    expect(denied).toHaveLength(1)
    const [statement] = denied
    expect(statement.Principal).toEqual({ AWS: "*" })
    expect(list(statement.Action)).toEqual(["s3:GetObject"])
    expect(list(statement.Resource).map(render)).toEqual([
      `arn:aws:s3:::${BUCKET}/*-exports-*`,
    ])
    expect(statement.Condition).toEqual({
      StringNotEquals: { "aws:PrincipalAccount": ACCOUNT },
    })
  })

  // O ciclo de vida só filtra por prefixo, tag ou tamanho: nenhum separa as
  // exportações das fotos, e um filtro errado apagaria fotos sem volta.
  it("não apaga objetos por ciclo de vida", () => {
    expect(bucket().Properties.LifecycleConfiguration).toBeUndefined()
  })

  it("aceita GET da loja e do admin, e PUT só do admin", () => {
    const rules = bucket().Properties.CorsConfiguration.CorsRules
    expect(
      rules.map((rule: any) => [rule.AllowedMethods, rule.AllowedOrigins])
    ).toEqual([
      [
        ["GET"],
        ["https://homolog.yespack.com.br", "https://admin.yespack.com.br"],
      ],
      [["PUT"], ["https://admin.yespack.com.br"]],
    ])
    expect(rules[1].AllowedHeaders).toEqual(["*"])
  })
})

describe("e-mail pelo SES", () => {
  const identity = () => only("AWS::SES::EmailIdentity")

  it("verifica o domínio com DKIM e MAIL FROM próprio", () => {
    expect(identity().Properties.EmailIdentity).toBe("yespack.com.br")
    // Sem DkimAttributes o padrão do SES é assinar; o CDK não pode desligar.
    expect(identity().Properties.DkimAttributes?.SigningEnabled).not.toBe(false)
    expect(identity().Properties.MailFromAttributes).toEqual({
      MailFromDomain: "envio.yespack.com.br",
      BehaviorOnMxFailure: "USE_DEFAULT_VALUE",
    })
  })

  it("suprime bounces e reclamações no conjunto padrão da identidade", () => {
    const set = only("AWS::SES::ConfigurationSet")
    expect(set.Properties.Name).toBe("facilecommerce-yespack")
    expect(set.Properties.SuppressionOptions).toEqual({
      SuppressedReasons: ["BOUNCE", "COMPLAINT"],
    })
    const [setId] = Object.keys(
      template.findResources("AWS::SES::ConfigurationSet")
    )
    expect(identity().Properties.ConfigurationSetAttributes).toEqual({
      ConfigurationSetName: { Ref: setId },
    })
  })

  it("publica os registros de DNS nas saídas", () => {
    const [identityId] = Object.keys(
      template.findResources("AWS::SES::EmailIdentity")
    )
    const token = (attribute: string) => ({
      Value: { "Fn::GetAtt": [identityId, attribute] },
    })
    expect(json.Outputs).toEqual({
      SesDkim1Name: token("DkimDNSTokenName1"),
      SesDkim1Value: token("DkimDNSTokenValue1"),
      SesDkim2Name: token("DkimDNSTokenName2"),
      SesDkim2Value: token("DkimDNSTokenValue2"),
      SesDkim3Name: token("DkimDNSTokenName3"),
      SesDkim3Value: token("DkimDNSTokenValue3"),
      SesMailFromDomain: { Value: "envio.yespack.com.br" },
      SesMailFromMx: { Value: "feedback-smtp.us-east-1.amazonses.com" },
    })
  })
})

describe("configuração no SSM", () => {
  it("publica o balde e a configuração de e-mail", () => {
    // O deploy.sh leva ao .env do backend tudo o que está neste caminho.
    const parameters = Object.fromEntries(
      ofType(store, "AWS::SSM::Parameter")
        .filter(({ Properties }) =>
          Properties.Name.startsWith("/facilecommerce/yespack/")
        )
        .map(({ Properties }) => {
          expect(Properties.Type).toBe("String")
          return [Properties.Name, render(Properties.Value)]
        })
    )
    expect(parameters).toEqual({
      "/facilecommerce/yespack/S3_FILE_BUCKET": BUCKET,
      "/facilecommerce/yespack/S3_FILE_URL": `https://${BUCKET}.s3.us-east-1.amazonaws.com`,
      "/facilecommerce/yespack/EMAIL_FROM": "pedidos@yespack.com.br",
      "/facilecommerce/yespack/EMAIL_OWNER_TO": "contato@yespack.com.br",
      "/facilecommerce/yespack/SES_REGION": REGION,
      "/facilecommerce/yespack/SES_CONFIGURATION_SET": JSON.stringify({
        Ref: Object.keys(
          template.findResources("AWS::SES::ConfigurationSet")
        )[0],
      }),
      "/facilecommerce/yespack/ADMIN_PUBLIC_URL": "https://admin.yespack.com.br",
      "/facilecommerce/yespack/BACKEND_PUBLIC_URL": "https://api.yespack.com.br",
    })
  })
})

// O script da Cloudflare lê os registros daqui: o usuário de deploy já lê
// /facilecommerce/*, mas não as saídas desta stack.
describe("registros de DNS no SSM", () => {
  it("publica os oito valores fora do caminho do backend", () => {
    const [identityId] = Object.keys(
      template.findResources("AWS::SES::EmailIdentity")
    )
    const token = (attribute: string) => ({
      "Fn::GetAtt": [identityId, attribute],
    })
    const parameters = Object.fromEntries(
      ofType(store, "AWS::SSM::Parameter")
        .filter(({ Properties }) =>
          Properties.Name.startsWith("/facilecommerce/dns/")
        )
        .map(({ Properties }) => {
          expect(Properties.Type).toBe("String")
          return [Properties.Name, Properties.Value]
        })
    )
    expect(parameters).toEqual({
      "/facilecommerce/dns/ses-dkim-1-name": token("DkimDNSTokenName1"),
      "/facilecommerce/dns/ses-dkim-1-value": token("DkimDNSTokenValue1"),
      "/facilecommerce/dns/ses-dkim-2-name": token("DkimDNSTokenName2"),
      "/facilecommerce/dns/ses-dkim-2-value": token("DkimDNSTokenValue2"),
      "/facilecommerce/dns/ses-dkim-3-name": token("DkimDNSTokenName3"),
      "/facilecommerce/dns/ses-dkim-3-value": token("DkimDNSTokenValue3"),
      "/facilecommerce/dns/ses-mail-from": "envio.yespack.com.br",
      "/facilecommerce/dns/ses-mail-from-mx":
        "feedback-smtp.us-east-1.amazonses.com",
    })
  })
})

describe("permissão do servidor", () => {
  const policyNamed = (name: string) => {
    const found = ofType(store, "AWS::IAM::Policy").filter(
      (policy) => policy.Properties.PolicyName === name
    )
    expect(found, name).toHaveLength(1)
    return found[0]
  }

  it("envia só com o remetente da loja, pelo conjunto e identidades da conta", () => {
    const policy = policyNamed("facilecommerce-yespack-email")
    const statements = policy.Properties.PolicyDocument.Statement
    expect(statements).toHaveLength(1)
    const [statement] = statements
    expect(statement.Effect).toBe("Allow")
    expect(list(statement.Action).sort()).toEqual([
      "ses:SendEmail",
      "ses:SendRawEmail",
    ])
    const [setId] = Object.keys(
      template.findResources("AWS::SES::ConfigurationSet")
    )
    const arn = `arn:aws:ses:${REGION}:${ACCOUNT}`
    expect(statement.Resource).toEqual([
      `${arn}:identity/*`,
      { "Fn::Join": ["", [`${arn}:configuration-set/`, { Ref: setId }]] },
    ])
    expect(statement.Condition).toEqual({
      StringEquals: { "ses:FromAddress": "pedidos@yespack.com.br" },
    })
  })

  it("lê, grava e apaga objetos só nesse balde", () => {
    const policy = policyNamed("facilecommerce-yespack-files")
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

  // O papel tem nome fixo: a stack da loja o cita pelo nome, sem exportação
  // nem referência fraca entre as stacks.
  it("cita o papel do servidor pelo nome, sem referência entre stacks", () => {
    const policies = ofType(store, "AWS::IAM::Policy")
    expect(policies).toHaveLength(2)
    for (const policy of policies) {
      expect(policy.Properties.Roles).toEqual(["facilecommerce-app-instance"])
    }
    expect(JSON.stringify(json)).not.toMatch(/Fn::GetStackOutput|Fn::ImportValue/)
    expect(store.dependencies).toContain(shared)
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

  it.each(["ssm:PutParameter", "ssm:AddTagsToResource"])(
    "%s só nos parâmetros do projeto",
    (action) => {
      expect(granting(action).flatMap((s) => s.resources)).toEqual([
        `arn:aws:ssm:${REGION}:${ACCOUNT}:parameter/facilecommerce/*`,
      ])
    }
  )

  it.each(["ssm:TerminateSession", "ssm:ResumeSession"])(
    "%s só nas próprias sessões",
    (action) => {
      expect(granting(action).flatMap((s) => s.resources)).toEqual([
        `arn:aws:ssm:${REGION}:${ACCOUNT}:session/\${aws:username}-*`,
      ])
    }
  )

  // O script da Cloudflare lê o IP do servidor no output da stack.
  it("cloudformation:DescribeStacks só na stack compartilhada", () => {
    expect(
      granting("cloudformation:DescribeStacks").flatMap((s) => s.resources)
    ).toEqual([
      `arn:aws:cloudformation:${REGION}:${ACCOUNT}:stack/FacileShared/*`,
    ])
  })

  // Ações que a AWS não deixa restringir a um recurso.
  const unscoped = [
    "ec2:DescribeInstances",
    "ssm:GetCommandInvocation",
    "ssm:ListCommandInvocations",
  ]

  it.each(unscoped)("permite %s", (action) => {
    expect(granting(action).flatMap((s) => s.resources)).toEqual(["*"])
  })

  it("não tem curinga total", () => {
    for (const statement of statements) {
      expect(statement.effect).toBe("Allow")
      expect(statement.actions).not.toContain("*")
      expect(statement.actions).not.toContain("*:*")
      if (statement.resources.includes("*")) {
        expect(unscoped).toEqual(expect.arrayContaining(statement.actions))
      }
    }
    expect(JSON.stringify(policy)).not.toContain("*:*")
  })
})
