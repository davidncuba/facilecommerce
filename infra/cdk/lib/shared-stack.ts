import { readFileSync } from "node:fs"
import { join } from "node:path"
import {
  CfnOutput,
  Duration,
  RemovalPolicy,
  Size,
  Stack,
  StackProps,
  Tags,
  Validations,
} from "aws-cdk-lib"
import * as cloudwatch from "aws-cdk-lib/aws-cloudwatch"
import { SnsAction } from "aws-cdk-lib/aws-cloudwatch-actions"
import * as ec2 from "aws-cdk-lib/aws-ec2"
import * as ecr from "aws-cdk-lib/aws-ecr"
import * as iam from "aws-cdk-lib/aws-iam"
import * as logs from "aws-cdk-lib/aws-logs"
import * as rds from "aws-cdk-lib/aws-rds"
import * as secretsmanager from "aws-cdk-lib/aws-secretsmanager"
import * as sns from "aws-cdk-lib/aws-sns"
import { Construct } from "constructs"

import { CLOUDFLARE_IPV4, CLOUDFLARE_IPV6 } from "./cloudflare-ips"

const GITHUB_ISSUER = "token.actions.githubusercontent.com"
// Formato imutável do GitHub: dono e repositório com os IDs numéricos
// (davidncuba = 43184034, facilecommerce = 1515234673). Um repositório
// recriado com o mesmo nome tem outro ID e não assume o papel.
const GITHUB_SUBJECT = "repo:davidncuba@43184034/facilecommerce@1515234673:ref:refs/heads/main"

// Fixo: a stack de cada loja cita o papel pelo nome.
export const INSTANCE_ROLE_NAME = "facilecommerce-app-instance"

// Grupo do servidor (Caddy, Redis) e da Yespack, criado antes de haver várias
// lojas. As outras lojas criam o próprio grupo na stack delas.
export const HOST_LOG_GROUP = "/facilecommerce/yespack"

// Precisa ser 2.30 ou mais novo (env_file com format: raw).
const COMPOSE_VERSION = "v2.40.3"
const COMPOSE_SHA256 =
  "d26373b19e89160546d15407516cc59f453030d9bc5b43ba7faf16f7b4980137"

/** Rede, servidor, banco, registro de imagens, deploy e alarmes. */
export class SharedStack extends Stack {
  public readonly vpc: ec2.Vpc
  public readonly instance: ec2.Instance
  public readonly instanceRole: iam.Role
  public readonly appSecurityGroup: ec2.SecurityGroup
  public readonly database: rds.DatabaseInstance
  public readonly dbSecret: secretsmanager.ISecret
  public readonly repository: ecr.Repository
  public readonly alarmTopic: sns.Topic

  // Fixas: com a conta definida, o CDK consultaria as zonas na AWS.
  get availabilityZones() {
    return ["us-east-1a", "us-east-1b"]
  }

  constructor(scope: Construct, id: string, props: StackProps) {
    super(scope, id, { ...props, tags: { project: "facilecommerce" } })
    Tags.of(this).add("project", "facilecommerce")
    Validations.of(this).acknowledge({
      id: "CloudFormation-Validate::W3010",
      reason: "zonas fixas de propósito, ver availabilityZones",
    })

    // Sem NAT Gateway, pelo custo: o banco não precisa sair para a internet.
    this.vpc = new ec2.Vpc(this, "Vpc", {
      vpcName: "facilecommerce",
      maxAzs: 2,
      natGateways: 0,
      subnetConfiguration: [
        { name: "public", subnetType: ec2.SubnetType.PUBLIC, cidrMask: 24 },
        {
          name: "isolated",
          subnetType: ec2.SubnetType.PRIVATE_ISOLATED,
          cidrMask: 24,
        },
      ],
    })

    // Só a Cloudflare chega ao servidor. Sem porta 22: o acesso é pelo SSM.
    this.appSecurityGroup = new ec2.SecurityGroup(this, "AppSecurityGroup", {
      vpc: this.vpc,
      securityGroupName: "facilecommerce-app",
      description: "HTTPS vindo somente da Cloudflare",
    })
    const cloudflare = [
      ...CLOUDFLARE_IPV4.map((cidr) => ec2.Peer.ipv4(cidr)),
      ...CLOUDFLARE_IPV6.map((cidr) => ec2.Peer.ipv6(cidr)),
    ]
    for (const peer of cloudflare) {
      this.appSecurityGroup.addIngressRule(peer, ec2.Port.tcp(443))
    }

    this.repository = new ecr.Repository(this, "Repository", {
      repositoryName: "facilecommerce/backend",
      imageScanOnPush: true,
      lifecycleRules: [{ maxImageCount: 10 }],
      removalPolicy: RemovalPolicy.RETAIN_ON_UPDATE_OR_DELETE,
    })

    // O driver awslogs do compose não cria o grupo.
    new logs.LogGroup(this, "LogGroup", {
      logGroupName: HOST_LOG_GROUP,
      retention: logs.RetentionDays.TWO_WEEKS,
      removalPolicy: RemovalPolicy.RETAIN_ON_UPDATE_OR_DELETE,
    })

    this.database = this.createDatabase()
    this.dbSecret = this.database.secret!
    this.instanceRole = this.createInstanceRole()
    this.instance = this.createInstance()

    const eip = new ec2.CfnEIP(this, "Eip", {
      domain: "vpc",
      instanceId: this.instance.instanceId,
    })
    new CfnOutput(this, "AppPublicIp", { value: eip.ref })

    this.createGithubDeployRole()
    this.alarmTopic = this.createAlarms()
  }

  private createDatabase() {
    const securityGroup = new ec2.SecurityGroup(this, "DbSecurityGroup", {
      vpc: this.vpc,
      securityGroupName: "facilecommerce-db",
      description: "Postgres vindo somente do servidor",
      allowAllOutbound: false,
    })
    securityGroup.addIngressRule(this.appSecurityGroup, ec2.Port.tcp(5432))

    return new rds.DatabaseInstance(this, "Database", {
      instanceIdentifier: "facilecommerce",
      engine: rds.DatabaseInstanceEngine.postgres({
        version: rds.PostgresEngineVersion.VER_16,
      }),
      instanceType: ec2.InstanceType.of(
        ec2.InstanceClass.T4G,
        ec2.InstanceSize.MICRO
      ),
      vpc: this.vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_ISOLATED },
      securityGroups: [securityGroup],
      publiclyAccessible: false,
      multiAz: false,
      allocatedStorage: 20,
      storageType: rds.StorageType.GP3,
      storageEncrypted: true,
      backupRetention: Duration.days(7),
      deletionProtection: true,
      credentials: rds.Credentials.fromGeneratedSecret("facile_admin", {
        secretName: "facilecommerce/rds-master",
      }),
    })
  }

  private createInstanceRole() {
    const role = new iam.Role(this, "InstanceRole", {
      roleName: INSTANCE_ROLE_NAME,
      assumedBy: new iam.ServicePrincipal("ec2.amazonaws.com"),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName(
          "AmazonSSMManagedInstanceCore"
        ),
      ],
    })
    // O servidor lê a configuração de todas as lojas e os segredos da borda,
    // e mais nada: o token da Cloudflare fica fora do alcance dele.
    const project = this.arn("ssm", "parameter/facilecommerce/*")
    const read = [
      "ssm:GetParameter",
      "ssm:GetParameters",
      "ssm:GetParameterHistory",
      "ssm:GetParametersByPath",
    ]
    role.addToPrincipalPolicy(
      new iam.PolicyStatement({
        actions: ["ssm:GetParametersByPath"],
        resources: [project],
      })
    )
    role.addToPrincipalPolicy(
      new iam.PolicyStatement({
        actions: ["ssm:GetParameter", "ssm:GetParameters"],
        resources: [project],
      })
    )
    // A AmazonSSMManagedInstanceCore dá GetParameter em "*", e só um Deny
    // explícito prevalece sobre ela.
    role.addToPrincipalPolicy(
      new iam.PolicyStatement({
        effect: iam.Effect.DENY,
        actions: read,
        notResources: [project],
      })
    )
    // O GetParametersByPath só confere o caminho pedido: um recursivo em
    // /facilecommerce/ ou /facilecommerce/cloudflare traria o token, por isso
    // esses caminhos também são negados.
    role.addToPrincipalPolicy(
      new iam.PolicyStatement({
        effect: iam.Effect.DENY,
        actions: read,
        resources: [
          this.arn("ssm", "parameter/facilecommerce/"),
          this.arn("ssm", "parameter/facilecommerce/cloudflare"),
          this.arn("ssm", "parameter/facilecommerce/cloudflare/*"),
        ],
      })
    )
    role.addToPrincipalPolicy(
      new iam.PolicyStatement({
        actions: ["secretsmanager:GetSecretValue"],
        resources: [this.dbSecret.secretArn],
      })
    )
    this.repository.grantPull(role)
    role.addToPrincipalPolicy(
      new iam.PolicyStatement({
        actions: ["cloudwatch:PutMetricData"],
        resources: ["*"],
        conditions: {
          StringEquals: { "cloudwatch:namespace": "facilecommerce" },
        },
      })
    )
    role.addToPrincipalPolicy(
      new iam.PolicyStatement({
        actions: [
          "logs:CreateLogStream",
          "logs:PutLogEvents",
          "logs:DescribeLogStreams",
        ],
        resources: [this.arn("logs", "log-group:/facilecommerce/*")],
      })
    )
    return role
  }

  private createInstance() {
    const instance = new ec2.Instance(this, "Instance", {
      instanceName: "facilecommerce-app",
      vpc: this.vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
      // O user data precisa de internet antes de o Elastic IP ser associado.
      associatePublicIpAddress: true,
      securityGroup: this.appSecurityGroup,
      role: this.instanceRole,
      instanceType: ec2.InstanceType.of(
        ec2.InstanceClass.T4G,
        ec2.InstanceSize.SMALL
      ),
      // Com latestAmazonLinux2023(), uma AMI nova trocaria a instância no
      // próximo cdk deploy.
      machineImage: ec2.MachineImage.resolveSsmParameterAtLaunch(
        "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-arm64"
      ),
      httpTokens: ec2.HttpTokens.REQUIRED,
      // Dois saltos: o backend, num container, usa o papel para o S3.
      httpPutResponseHopLimit: 2,
      blockDevices: [
        {
          deviceName: "/dev/xvda",
          volume: ec2.BlockDeviceVolume.ebs(30, {
            volumeType: ec2.EbsDeviceVolumeType.GP3,
            encrypted: true,
          }),
        },
      ],
      propagateTagsToVolumeOnCreation: true,
      userData: this.userData(),
    })
    Tags.of(instance).add("facilecommerce:role", "app")
    return instance
  }

  private userData() {
    const facileDeploy = readFileSync(
      join(__dirname, "user-data/facile-deploy.sh"),
      "utf8"
    ).trimEnd()
    const compose = "/usr/local/lib/docker/cli-plugins/docker-compose"
    const userData = ec2.UserData.forLinux()
    userData.addCommands(
      "set -euo pipefail",
      // O container de migração roda ao lado do backend antigo, em 2 GB.
      "dd if=/dev/zero of=/swapfile bs=1M count=2048",
      "chmod 600 /swapfile",
      "mkswap /swapfile",
      "swapon /swapfile",
      "echo '/swapfile none swap sw 0 0' >> /etc/fstab",
      "dnf install -y docker python3 awscli-2",
      `mkdir -p ${compose.replace("/docker-compose", "")}`,
      "curl -fsSL --retry 5 --retry-all-errors -o /tmp/docker-compose " +
        "https://github.com/docker/compose/releases/download/" +
        `${COMPOSE_VERSION}/docker-compose-linux-aarch64`,
      `echo '${COMPOSE_SHA256}  /tmp/docker-compose' | sha256sum -c -`,
      `install -m 755 /tmp/docker-compose ${compose}`,
      "rm /tmp/docker-compose",
      "systemctl enable --now docker",
      "mkdir -p /opt/facilecommerce/bin /opt/facilecommerce/releases /etc/facilecommerce",
      `printf 'DB_HOST=%s\\n' '${this.database.dbInstanceEndpointAddress}' > /etc/facilecommerce/host.env`,
      `cat > /opt/facilecommerce/bin/facile-deploy <<'FACILE_DEPLOY'\n${facileDeploy}\nFACILE_DEPLOY`,
      "chmod 755 /opt/facilecommerce/bin/facile-deploy",
      // Antes do primeiro deploy não há script, e o serviço é pulado.
      `cat > /etc/systemd/system/facile-health.service <<'UNIT'
[Unit]
Description=Envia a metrica BackendHealthy ao CloudWatch
ConditionPathExists=/opt/facilecommerce/current/health-metric.sh

[Service]
Type=oneshot
Environment=AWS_REGION=us-east-1
ExecStart=/usr/bin/bash /opt/facilecommerce/current/health-metric.sh
UNIT`,
      `cat > /etc/systemd/system/facile-health.timer <<'UNIT'
[Unit]
Description=Confere o backend a cada minuto

[Timer]
OnCalendar=minutely
AccuracySec=5s

[Install]
WantedBy=timers.target
UNIT`,
      "systemctl daemon-reload",
      "systemctl enable --now facile-health.timer"
    )
    return userData
  }

  // O GitHub Actions, só no main: envia a imagem e manda o deploy pelo SSM.
  private createGithubDeployRole() {
    const provider = new iam.OidcProviderNative(this, "GithubOidc", {
      url: `https://${GITHUB_ISSUER}`,
      clientIds: ["sts.amazonaws.com"],
    })
    const role = new iam.Role(this, "GithubDeployRole", {
      roleName: "facilecommerce-github-deploy",
      assumedBy: new iam.WebIdentityPrincipal(provider.oidcProviderArn, {
        StringEquals: {
          [`${GITHUB_ISSUER}:sub`]: GITHUB_SUBJECT,
          [`${GITHUB_ISSUER}:aud`]: "sts.amazonaws.com",
        },
      }),
    })
    this.repository.grantPush(role)
    // O job de deploy confere se a imagem do SHA existe.
    this.repository.grant(role, "ecr:DescribeImages", "ecr:BatchGetImage")
    role.addToPrincipalPolicy(
      new iam.PolicyStatement({
        actions: ["ssm:SendCommand"],
        resources: [
          `arn:aws:ssm:${this.region}::document/AWS-RunShellScript`,
        ],
      })
    )
    role.addToPrincipalPolicy(
      new iam.PolicyStatement({
        actions: ["ssm:SendCommand"],
        resources: [this.arn("ec2", "instance/*")],
        conditions: {
          StringEquals: { "ssm:resourceTag/facilecommerce:role": "app" },
        },
      })
    )
    role.addToPrincipalPolicy(
      new iam.PolicyStatement({
        actions: [
          "ssm:GetCommandInvocation",
          "ssm:ListCommandInvocations",
          "ec2:DescribeInstances",
        ],
        resources: ["*"],
      })
    )
  }

  private createAlarms() {
    const topic = new sns.Topic(this, "AlarmTopic", {
      topicName: "facilecommerce-alarms",
    })
    // O CloudFormation lê o e-mail do SSM no deploy: ele não fica no Git.
    new sns.Subscription(this, "AlarmEmail", {
      topic,
      protocol: sns.SubscriptionProtocol.EMAIL,
      endpoint: "{{resolve:ssm:/facilecommerce/config/alarm-email}}",
    })

    const { LESS_THAN_THRESHOLD, GREATER_THAN_THRESHOLD } =
      cloudwatch.ComparisonOperator
    const alarms: [string, cloudwatch.AlarmProps][] = [
      [
        "ec2-status",
        {
          metric: new cloudwatch.Metric({
            namespace: "AWS/EC2",
            metricName: "StatusCheckFailed",
            dimensionsMap: { InstanceId: this.instance.instanceId },
            statistic: "Maximum",
            period: Duration.minutes(1),
          }),
          threshold: 1,
          evaluationPeriods: 3,
        },
      ],
      [
        "rds-storage",
        {
          metric: this.database.metricFreeStorageSpace({
            statistic: "Minimum",
            period: Duration.minutes(5),
          }),
          threshold: Size.gibibytes(2).toBytes(),
          comparisonOperator: LESS_THAN_THRESHOLD,
          evaluationPeriods: 1,
        },
      ],
      [
        "rds-cpu",
        {
          metric: this.database.metricCPUUtilization({
            period: Duration.minutes(5),
          }),
          threshold: 80,
          comparisonOperator: GREATER_THAN_THRESHOLD,
          evaluationPeriods: 3,
        },
      ],
      [
        "backend-health",
        {
          metric: new cloudwatch.Metric({
            namespace: "facilecommerce",
            metricName: "BackendHealthy",
            statistic: "Minimum",
            period: Duration.minutes(1),
          }),
          threshold: 1,
          comparisonOperator: LESS_THAN_THRESHOLD,
          evaluationPeriods: 5,
          // Servidor parado não envia nada, e isso também é falha.
          treatMissingData: cloudwatch.TreatMissingData.BREACHING,
        },
      ],
    ]
    for (const [name, alarmProps] of alarms) {
      new cloudwatch.Alarm(this, name, {
        alarmName: `facilecommerce-${name}`,
        ...alarmProps,
      }).addAlarmAction(new SnsAction(topic))
    }
    return topic
  }

  private arn(service: string, resource: string) {
    return `arn:aws:${service}:${this.region}:${this.account}:${resource}`
  }
}
