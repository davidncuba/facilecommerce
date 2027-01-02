import { App } from "aws-cdk-lib"
import { Match, Template } from "aws-cdk-lib/assertions"
import { describe, expect, it } from "vitest"

import cdkJson from "../cdk.json"
import { CLOUDFLARE_IPV4, CLOUDFLARE_IPV6 } from "../lib/cloudflare-ips"
import { SharedStack } from "../lib/shared-stack"
import before from "./fixtures/yespack-resources-before.json"
import { resourceNames } from "./resource-names"

const ACCOUNT = "887970540108"
const REGION = "us-east-1"

const stack = new SharedStack(new App({ context: cdkJson.context }), "FacileShared", {
  env: { account: ACCOUNT, region: REGION },
})
const template = Template.fromStack(stack)
const json = template.toJSON()

type Resource = { Type: string; Properties: any; DeletionPolicy?: string }

const ofType = (type: string) =>
  Object.entries(json.Resources as Record<string, Resource>).filter(
    ([, resource]) => resource.Type === type
  )

const only = (type: string): [string, Resource] => {
  const found = ofType(type)
  expect(found, type).toHaveLength(1)
  return found[0]
}

// Troca Ref, GetAtt e Join por texto, para comparar ARNs e o user data.
const render = (value: any): string => {
  if (typeof value === "string") return value
  if (value["Fn::Join"]) {
    const [separator, parts] = value["Fn::Join"]
    return parts.map(render).join(separator)
  }
  if (value["Fn::GetAtt"]) return `<${value["Fn::GetAtt"].join(".")}>`
  if (value["Fn::Base64"]) return render(value["Fn::Base64"])
  if (value.Ref === "AWS::Partition") return "aws"
  if (value.Ref) return `<${value.Ref}>`
  return JSON.stringify(value)
}

const list = <T>(value: T | T[]): T[] =>
  Array.isArray(value) ? value : [value]

// Todas as permissões em linha de um papel.
const statementsOf = (roleName: string) => {
  const roleId = ofType("AWS::IAM::Role").find(
    ([, role]) => role.Properties.RoleName === roleName
  )![0]
  return ofType("AWS::IAM::Policy")
    .filter(([, policy]) =>
      policy.Properties.Roles.some((role: any) => role.Ref === roleId)
    )
    .flatMap(([, policy]) => policy.Properties.PolicyDocument.Statement)
    .map((statement: any) => ({
      effect: statement.Effect as string,
      // O CDK reordena ações e recursos (minimizePolicies).
      actions: list<string>(statement.Action).sort(),
      resources: list<any>(statement.Resource ?? []).map(render).sort(),
      notResources: list<any>(statement.NotResource ?? []).map(render).sort(),
      condition: statement.Condition,
    }))
}

const resourcesFor = (roleName: string, action: string) =>
  statementsOf(roleName)
    .filter((statement) => statement.effect === "Allow")
    .filter((statement) => statement.actions.includes(action))
    .flatMap((statement) => statement.resources)

describe("rede", () => {
  // Fora da lista de recursos aprovados.
  it("não cria Lambda nem recurso customizado", () => {
    template.resourceCountIs("AWS::Lambda::Function", 0)
    const custom = Object.values(json.Resources as Record<string, Resource>)
      .map((resource) => resource.Type)
      .filter((type) => type.startsWith("Custom::"))
    expect(custom).toEqual([])
  })

  it("o synth não precisa consultar a AWS", () => {
    const app = new App({ context: cdkJson.context })
    new SharedStack(app, "FacileShared", {
      env: { account: ACCOUNT, region: REGION },
    })
    expect(app.synth().manifest.missing).toBeUndefined()
  })

  it("não tem NAT Gateway", () => {
    template.resourceCountIs("AWS::EC2::NatGateway", 0)
  })

  it("tem uma VPC com sub-redes públicas e isoladas", () => {
    template.resourceCountIs("AWS::EC2::VPC", 1)
    const types = ofType("AWS::EC2::Subnet").map(
      ([, subnet]) =>
        subnet.Properties.Tags.find(
          (tag: any) => tag.Key === "aws-cdk:subnet-type"
        ).Value
    )
    expect(new Set(types)).toEqual(new Set(["Public", "Isolated"]))
  })
})

const appSecurityGroup = () =>
  ofType("AWS::EC2::SecurityGroup").find(
    ([, group]) => group.Properties.GroupName === "facilecommerce-app"
  )!

describe("security group da app", () => {
  it("só aceita a porta 443 TCP das faixas da Cloudflare", () => {
    const [id, group] = appSecurityGroup()
    const ingress: any[] = group.Properties.SecurityGroupIngress
    for (const rule of ingress) {
      expect(rule).toMatchObject({
        IpProtocol: "tcp",
        FromPort: 443,
        ToPort: 443,
      })
    }
    expect(ingress.map((rule) => rule.CidrIp ?? rule.CidrIpv6).sort()).toEqual(
      [...CLOUDFLARE_IPV4, ...CLOUDFLARE_IPV6].sort()
    )
    // Nenhuma regra avulsa acrescenta outra origem.
    for (const [, rule] of ofType("AWS::EC2::SecurityGroupIngress")) {
      expect(render(rule.Properties.GroupId)).not.toContain(id)
    }
  })

  it("não abre a porta 22 nem o mundo inteiro", () => {
    const rules = [
      ...ofType("AWS::EC2::SecurityGroup").flatMap(
        ([, group]) => group.Properties.SecurityGroupIngress ?? []
      ),
      ...ofType("AWS::EC2::SecurityGroupIngress").map(
        ([, rule]) => rule.Properties
      ),
    ]
    for (const rule of rules) {
      expect(rule.FromPort).not.toBe(22)
      expect(rule.CidrIp).not.toBe("0.0.0.0/0")
      expect(rule.CidrIpv6).not.toBe("::/0")
    }
  })

  it("tem faixas IPv4 e IPv6", () => {
    expect(CLOUDFLARE_IPV4.length).toBeGreaterThan(10)
    expect(CLOUDFLARE_IPV6.length).toBeGreaterThan(5)
  })
})

describe("instância", () => {
  it("é uma t4g.small Amazon Linux 2023 arm64", () => {
    template.hasResourceProperties("AWS::EC2::Instance", {
      InstanceType: "t4g.small",
      // Resolvida só no lançamento: uma AMI nova não troca a instância.
      ImageId:
        "resolve:ssm:/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-arm64",
    })
  })

  it("exige IMDSv2 com dois saltos", () => {
    template.hasResourceProperties("AWS::EC2::Instance", {
      MetadataOptions: {
        HttpTokens: "required",
        HttpPutResponseHopLimit: 2,
      },
    })
  })

  it("tem disco gp3 criptografado de 30 GB e a tag do papel", () => {
    const [, instance] = only("AWS::EC2::Instance")
    expect(instance.Properties.BlockDeviceMappings).toEqual([
      {
        DeviceName: "/dev/xvda",
        Ebs: { VolumeSize: 30, VolumeType: "gp3", Encrypted: true },
      },
    ])
    expect(instance.Properties.PropagateTagsToVolumeOnCreation).toBe(true)
    expect(instance.Properties.Tags).toContainEqual({
      Key: "facilecommerce:role",
      Value: "app",
    })
  })

  it("tem um Elastic IP associado e exportado", () => {
    const [instanceId] = only("AWS::EC2::Instance")
    const [eipId, eip] = only("AWS::EC2::EIP")
    expect(eip.Properties.InstanceId).toEqual({ Ref: instanceId })
    expect(render(json.Outputs.AppPublicIp.Value)).toBe(`<${eipId}>`)
  })

  it("prepara o servidor no user data", () => {
    const [, instance] = only("AWS::EC2::Instance")
    const script = render(instance.Properties.UserData)
    for (const expected of [
      "set -euo pipefail",
      "dnf install -y docker python3 awscli-2",
      "systemctl enable --now docker",
      "/swapfile",
      "docker/compose/releases/download/v2.40.3/docker-compose-linux-aarch64",
      "d26373b19e89160546d15407516cc59f453030d9bc5b43ba7faf16f7b4980137",
      "sha256sum -c",
      "/opt/facilecommerce/bin/facile-deploy",
      "flock -n",
      "OnCalendar=minutely",
      "/opt/facilecommerce/current/health-metric.sh",
      "systemctl enable --now facile-health.timer",
    ]) {
      expect(script).toContain(expected)
    }
    const [databaseId] = only("AWS::RDS::DBInstance")
    expect(script).toContain(
      `'DB_HOST=%s\\n' '<${databaseId}.Endpoint.Address>' > /etc/facilecommerce/host.env`
    )
    // Limite do EC2 para o user data.
    expect(Buffer.byteLength(script)).toBeLessThan(16_000)
  })
})

describe("papel da instância", () => {
  const role = "facilecommerce-app-instance"

  it("usa o SSM", () => {
    template.hasResourceProperties("AWS::IAM::Role", {
      RoleName: role,
      ManagedPolicyArns: [
        Match.objectLike({
          "Fn::Join": Match.arrayWith([
            Match.arrayWith([
              ":iam::aws:policy/AmazonSSMManagedInstanceCore",
            ]),
          ]),
        }),
      ],
    })
  })

  const parameter = (name: string) =>
    `arn:aws:ssm:${REGION}:${ACCOUNT}:parameter/facilecommerce/${name}`

  it("permite ler a configuração das lojas e os segredos da borda", () => {
    for (const action of [
      "ssm:GetParametersByPath",
      "ssm:GetParameter",
      "ssm:GetParameters",
    ]) {
      expect(resourcesFor(role, action)).toEqual([parameter("*")])
    }
    // Vale para qualquer loja: nenhuma é citada pelo nome.
    expect(JSON.stringify(statementsOf(role))).not.toContain("yespack")
  })

  const READ = [
    "ssm:GetParameter",
    "ssm:GetParameterHistory",
    "ssm:GetParameters",
    "ssm:GetParametersByPath",
  ]

  // A AmazonSSMManagedInstanceCore dá GetParameter em "*": só o Deny segura.
  it("nega os parâmetros fora do projeto, mesmo com a política gerenciada", () => {
    const deny = statementsOf(role).filter(
      (item) => item.effect === "Deny" && item.notResources.length > 0
    )
    expect(deny).toEqual([
      {
        effect: "Deny",
        actions: READ,
        resources: [],
        notResources: [parameter("*")],
        condition: undefined,
      },
    ])
  })

  // O GetParametersByPath recursivo num caminho acima do token o devolveria,
  // por isso também os caminhos ancestrais ficam negados.
  it("nunca lê o token da Cloudflare", () => {
    const deny = statementsOf(role).filter(
      (item) => item.effect === "Deny" && item.resources.length > 0
    )
    expect(deny).toEqual([
      {
        effect: "Deny",
        actions: READ,
        resources: [
          parameter(""),
          parameter("cloudflare"),
          parameter("cloudflare/*"),
        ],
        notResources: [],
        condition: undefined,
      },
    ])
  })

  it("lê só o segredo do RDS", () => {
    const [attachmentId] = only("AWS::SecretsManager::SecretTargetAttachment")
    const [secretId] = only("AWS::SecretsManager::Secret")
    const resources = resourcesFor(role, "secretsmanager:GetSecretValue")
    expect(resources).toHaveLength(1)
    expect([`<${attachmentId}>`, `<${secretId}>`]).toContain(resources[0])
  })

  it("puxa imagens só do repositório", () => {
    const [repositoryId] = only("AWS::ECR::Repository")
    for (const action of ["ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer"]) {
      expect(resourcesFor(role, action)).toEqual([`<${repositoryId}.Arn>`])
    }
    expect(resourcesFor(role, "ecr:PutImage")).toEqual([])
  })

  it("publica métricas só no namespace facilecommerce", () => {
    const statement = statementsOf(role).find((item) =>
      item.actions.includes("cloudwatch:PutMetricData")
    )!
    expect(statement.condition).toEqual({
      StringEquals: { "cloudwatch:namespace": "facilecommerce" },
    })
  })

  it("escreve só nos logs do projeto", () => {
    for (const action of ["logs:CreateLogStream", "logs:PutLogEvents"]) {
      expect(resourcesFor(role, action)).toEqual([
        `arn:aws:logs:${REGION}:${ACCOUNT}:log-group:/facilecommerce/*`,
      ])
    }
  })
})

describe("RDS", () => {
  it("é um Postgres 16 pequeno, criptografado e privado", () => {
    template.hasResourceProperties("AWS::RDS::DBInstance", {
      DBInstanceClass: "db.t4g.micro",
      Engine: "postgres",
      EngineVersion: "16",
      AllocatedStorage: "20",
      StorageType: "gp3",
      StorageEncrypted: true,
      PubliclyAccessible: false,
      MultiAZ: false,
      BackupRetentionPeriod: 7,
      DeletionProtection: true,
      MaxAllocatedStorage: Match.absent(),
    })
  })

  it("fica nas sub-redes isoladas", () => {
    const [, group] = only("AWS::RDS::DBSubnetGroup")
    for (const subnet of group.Properties.SubnetIds) {
      expect(subnet.Ref).toContain("isolated")
    }
  })

  it("só aceita 5432 do security group da app", () => {
    const [appId] = appSecurityGroup()
    const [, rule] = only("AWS::EC2::SecurityGroupIngress")
    const [, database] = only("AWS::RDS::DBInstance")
    expect(rule.Properties.SourceSecurityGroupId).toEqual({
      "Fn::GetAtt": [appId, "GroupId"],
    })
    expect(database.Properties.VPCSecurityGroups).toEqual([
      rule.Properties.GroupId,
    ])
    expect(rule.Properties.IpProtocol).toBe("tcp")
  })

  it("gera o segredo facilecommerce/rds-master", () => {
    template.hasResourceProperties("AWS::SecretsManager::Secret", {
      Name: "facilecommerce/rds-master",
      GenerateSecretString: Match.anyValue(),
    })
  })
})

describe("ECR e logs", () => {
  it("guarda 10 imagens e varre no push", () => {
    const [, repository] = only("AWS::ECR::Repository")
    expect(repository.Properties.RepositoryName).toBe("facilecommerce/backend")
    expect(repository.Properties.ImageScanningConfiguration).toEqual({
      ScanOnPush: true,
    })
    const policy = JSON.parse(
      repository.Properties.LifecyclePolicy.LifecyclePolicyText
    )
    expect(policy.rules).toHaveLength(1)
    expect(policy.rules[0].selection).toMatchObject({
      tagStatus: "any",
      countType: "imageCountMoreThan",
      countNumber: 10,
    })
  })

  it("tem o grupo de logs com 14 dias", () => {
    template.hasResourceProperties("AWS::Logs::LogGroup", {
      LogGroupName: "/facilecommerce/yespack",
      RetentionInDays: 14,
    })
  })
})

describe("papel do GitHub", () => {
  const role = "facilecommerce-github-deploy"

  it("federa só o main do repositório", () => {
    const [providerId, provider] = only("AWS::IAM::OIDCProvider")
    expect(provider.Properties.Url).toBe(
      "https://token.actions.githubusercontent.com"
    )
    expect(provider.Properties.ClientIdList).toEqual(["sts.amazonaws.com"])
    template.hasResourceProperties("AWS::IAM::Role", {
      RoleName: role,
      AssumeRolePolicyDocument: {
        Statement: [
          {
            Action: "sts:AssumeRoleWithWebIdentity",
            Effect: "Allow",
            Principal: { Federated: { Ref: providerId } },
            Condition: {
              StringEquals: {
                "token.actions.githubusercontent.com:sub":
                  "repo:davidncuba@43184034/facilecommerce@1515234673:ref:refs/heads/main",
                "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
              },
            },
          },
        ],
        Version: "2012-10-17",
      },
      ManagedPolicyArns: Match.absent(),
    })
  })

  it("tem só as permissões do deploy", () => {
    const actions = statementsOf(role).flatMap((item) => item.actions)
    expect(new Set(actions)).toEqual(
      new Set([
        "ecr:GetAuthorizationToken",
        "ecr:BatchCheckLayerAvailability",
        "ecr:BatchGetImage",
        "ecr:CompleteLayerUpload",
        "ecr:DescribeImages",
        "ecr:InitiateLayerUpload",
        "ecr:PutImage",
        "ecr:UploadLayerPart",
        "ssm:SendCommand",
        "ssm:GetCommandInvocation",
        "ssm:ListCommandInvocations",
        "ec2:DescribeInstances",
      ])
    )
    const [repositoryId] = only("AWS::ECR::Repository")
    expect(resourcesFor(role, "ecr:PutImage")).toEqual([
      `<${repositoryId}.Arn>`,
    ])
  })

  it("só manda shell para a instância com a tag do projeto", () => {
    const statements = statementsOf(role).filter((item) =>
      item.actions.includes("ssm:SendCommand")
    )
    expect(statements).toMatchObject([
      {
        actions: ["ssm:SendCommand"],
        resources: [`arn:aws:ssm:${REGION}::document/AWS-RunShellScript`],
        condition: undefined,
      },
      {
        actions: ["ssm:SendCommand"],
        resources: [`arn:aws:ec2:${REGION}:${ACCOUNT}:instance/*`],
        condition: {
          StringEquals: { "ssm:resourceTag/facilecommerce:role": "app" },
        },
      },
    ])
  })
})

describe("alarmes", () => {
  it("avisa por e-mail lido do SSM no deploy", () => {
    const [topicId] = only("AWS::SNS::Topic")
    template.hasResourceProperties("AWS::SNS::Subscription", {
      TopicArn: { Ref: topicId },
      Protocol: "email",
      Endpoint: "{{resolve:ssm:/facilecommerce/config/alarm-email}}",
    })
    const alarms = ofType("AWS::CloudWatch::Alarm")
    expect(alarms).toHaveLength(4)
    for (const [, alarm] of alarms) {
      expect(alarm.Properties.AlarmActions).toEqual([{ Ref: topicId }])
    }
  })

  it("vigia o status check da EC2", () => {
    const [instanceId] = only("AWS::EC2::Instance")
    template.hasResourceProperties("AWS::CloudWatch::Alarm", {
      Namespace: "AWS/EC2",
      MetricName: "StatusCheckFailed",
      Dimensions: [{ Name: "InstanceId", Value: { Ref: instanceId } }],
      Threshold: 1,
      ComparisonOperator: "GreaterThanOrEqualToThreshold",
    })
  })

  it("vigia o disco e a CPU do banco", () => {
    template.hasResourceProperties("AWS::CloudWatch::Alarm", {
      Namespace: "AWS/RDS",
      MetricName: "FreeStorageSpace",
      Threshold: 2 * 1024 ** 3,
      ComparisonOperator: "LessThanThreshold",
    })
    template.hasResourceProperties("AWS::CloudWatch::Alarm", {
      Namespace: "AWS/RDS",
      MetricName: "CPUUtilization",
      Threshold: 80,
      ComparisonOperator: "GreaterThanThreshold",
      Period: 300,
      EvaluationPeriods: 3,
    })
  })

  it("vigia o /health, e a falta de dado também alarma", () => {
    template.hasResourceProperties("AWS::CloudWatch::Alarm", {
      Namespace: "facilecommerce",
      MetricName: "BackendHealthy",
      Threshold: 1,
      ComparisonOperator: "LessThanThreshold",
      Period: 60,
      EvaluationPeriods: 5,
      TreatMissingData: "breaching",
    })
  })
})

describe("tags", () => {
  // Tipos da stack sem a propriedade Tags no CloudFormation.
  const untaggable = [
    "AWS::EC2::Route",
    "AWS::EC2::SecurityGroupIngress",
    "AWS::EC2::SubnetRouteTableAssociation",
    "AWS::EC2::VPCGatewayAttachment",
    "AWS::IAM::InstanceProfile",
    "AWS::IAM::Policy",
    "AWS::SecretsManager::SecretTargetAttachment",
    "AWS::SNS::Subscription",
  ]

  it("marca project=facilecommerce em tudo que aceita tag", () => {
    const missing = Object.values(json.Resources as Record<string, Resource>)
      .filter((resource) => !untaggable.includes(resource.Type))
      .filter(
        (resource) =>
          !resource.Properties?.Tags?.some(
            (tag: any) =>
              tag.Key === "project" && tag.Value === "facilecommerce"
          )
      )
      .map((resource) => resource.Type)
    expect(missing).toEqual([])
  })

  // O que o CloudFormation cria por conta própria herda as tags da stack.
  it("marca também a stack", () => {
    const app = new App({ context: cdkJson.context })
    new SharedStack(app, "FacileShared", {
      env: { account: ACCOUNT, region: REGION },
    })
    expect(app.synth().getStackByName("FacileShared").tags).toEqual({
      project: "facilecommerce",
    })
  })
})

// Um recurso com outro ID lógico, tipo ou nome seria recriado no cdk deploy.
// Aqui a política do papel da instância muda só por dentro.
describe("nada muda de nome", () => {
  it("tem os mesmos recursos de antes, com o mesmo ID, tipo e nome", () => {
    expect(resourceNames(stack)).toEqual(before["FacileShared"])
  })
})
