import { CfnOutput, RemovalPolicy, Stack, StackProps, Tags } from "aws-cdk-lib"
import * as iam from "aws-cdk-lib/aws-iam"
import * as logs from "aws-cdk-lib/aws-logs"
import * as s3 from "aws-cdk-lib/aws-s3"
import * as secretsmanager from "aws-cdk-lib/aws-secretsmanager"
import * as ses from "aws-cdk-lib/aws-ses"
import * as ssm from "aws-cdk-lib/aws-ssm"
import { legacyNames, type StoreDeploy } from "@facilecommerce/infra-stores"
import { Construct } from "constructs"

import { HOST_LOG_GROUP, INSTANCE_ROLE_NAME, SharedStack } from "./shared-stack"

export interface StoreStackProps extends StackProps {
  shared: SharedStack
  store: StoreDeploy
}

/** O que é de uma loja só: usuário de banco, logs, balde de arquivos, e-mail e
 * o acesso do servidor a eles. Balde e e-mail só se a loja os usa. */
export class StoreStack extends Stack {
  constructor(scope: Construct, id: string, props: StoreStackProps) {
    super(scope, id, { ...props, tags: { project: "facilecommerce" } })
    Tags.of(this).add("project", "facilecommerce")
    const { shared, store } = props
    const { slug } = store

    // As políticas ficam nesta stack: um grant no papel criaria dependência
    // circular com a stack compartilhada. O papel é citado pelo nome, para não
    // haver referência entre stacks; a dependência só mantém a ordem.
    this.addStackDependency(shared)
    const instanceRole = iam.Role.fromRoleName(
      this,
      "InstanceRole",
      INSTANCE_ROLE_NAME
    )

    const parameters: Record<string, string> = {
      ADMIN_PUBLIC_URL: `https://${store.domains.admin}`,
      BACKEND_PUBLIC_URL: `https://${store.domains.api}`,
    }
    if (store.features.files === "s3") {
      Object.assign(parameters, this.createFiles(slug, store, instanceRole))
    }
    if (store.features.email && store.email) {
      Object.assign(parameters, this.createEmail(slug, store, store.email, instanceRole))
    }
    for (const [name, stringValue] of Object.entries(parameters)) {
      new ssm.StringParameter(this, name, {
        parameterName: `/facilecommerce/${slug}/${name}`,
        stringValue,
      })
    }

    this.createDatabaseUser(slug, instanceRole)

    // O driver awslogs não cria o grupo. O do servidor, que é o da Yespack,
    // fica na stack compartilhada.
    const { logGroup } = legacyNames(store)
    if (logGroup !== HOST_LOG_GROUP) {
      new logs.LogGroup(this, "LogGroup", {
        logGroupName: logGroup,
        retention: logs.RetentionDays.TWO_WEEKS,
        removalPolicy: RemovalPolicy.RETAIN_ON_UPDATE_OR_DELETE,
      })
    }
  }

  // O deploy.sh cria o usuário no Postgres com esta senha. RETAIN em toda
  // loja: quem tira uma loja apaga o segredo à mão, depois do banco.
  private createDatabaseUser(slug: string, instanceRole: iam.IRole) {
    const secret = new secretsmanager.Secret(this, "DbSecret", {
      secretName: `facilecommerce/db/${slug}`,
      generateSecretString: {
        secretStringTemplate: JSON.stringify({ username: `fc_${slug}_app` }),
        generateStringKey: "password",
        passwordLength: 40,
        excludePunctuation: true,
      },
      removalPolicy: RemovalPolicy.RETAIN,
    })
    new iam.Policy(this, "DbAccess", {
      policyName: `facilecommerce-${slug}-db`,
      roles: [instanceRole],
      statements: [
        new iam.PolicyStatement({
          actions: ["secretsmanager:GetSecretValue"],
          resources: [secret.secretArn],
        }),
      ],
    })
  }

  private createFiles(slug: string, store: StoreDeploy, instanceRole: iam.IRole) {
    const admin = `https://${store.domains.admin}`
    // Fotos de produto são públicas por política, sem ACL e sem listagem.
    const bucket = new s3.Bucket(this, "Files", {
      bucketName: `facilecommerce-${slug}-files-${this.account}`,
      encryption: s3.BucketEncryption.S3_MANAGED,
      objectOwnership: s3.ObjectOwnership.BUCKET_OWNER_ENFORCED,
      blockPublicAccess: new s3.BlockPublicAccess({
        blockPublicAcls: true,
        ignorePublicAcls: true,
        blockPublicPolicy: false,
        restrictPublicBuckets: false,
      }),
      cors: [
        {
          allowedMethods: [s3.HttpMethods.GET],
          allowedOrigins: [...store.storefront.origins, admin],
          allowedHeaders: ["*"],
        },
        // A importação de CSV do admin envia direto ao balde, com URL assinada.
        {
          allowedMethods: [s3.HttpMethods.PUT],
          allowedOrigins: [admin],
          allowedHeaders: ["*"],
        },
      ],
      removalPolicy: RemovalPolicy.RETAIN,
    })
    bucket.addToResourcePolicy(
      new iam.PolicyStatement({
        actions: ["s3:GetObject"],
        principals: [new iam.AnyPrincipal()],
        resources: [bucket.arnForObjects("*")],
      })
    )

    // As exportações do admin (<ts>-order-exports-<id>.csv e afins) têm dados
    // pessoais. Só a conta as lê, e a URL assinada do admin continua valendo.
    bucket.addToResourcePolicy(
      new iam.PolicyStatement({
        effect: iam.Effect.DENY,
        actions: ["s3:GetObject"],
        principals: [new iam.AnyPrincipal()],
        resources: [bucket.arnForObjects("*-exports-*")],
        conditions: {
          StringNotEquals: { "aws:PrincipalAccount": this.account },
        },
      })
    )

    new iam.Policy(this, "FilesAccess", {
      policyName: `facilecommerce-${slug}-files`,
      roles: [instanceRole],
      statements: [
        new iam.PolicyStatement({
          actions: ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
          resources: [bucket.arnForObjects("*")],
        }),
      ],
    })

    return {
      S3_FILE_BUCKET: bucket.bucketName,
      S3_FILE_URL: `https://${bucket.bucketName}.s3.${this.region}.amazonaws.com`,
    }
  }

  private createEmail(
    slug: string,
    store: StoreDeploy,
    email: NonNullable<StoreDeploy["email"]>,
    instanceRole: iam.IRole
  ) {
    // E-mails do pedido. Os registros de DNS (saídas abaixo) são criados pelo
    // script da Cloudflare; o MAIL FROM próprio separa o SPF do SES do SPF do
    // Google no domínio raiz.
    const domain = email.domain
    const emailFrom = email.from
    const mailFromDomain = `envio.${domain}`
    const configurationSet = new ses.ConfigurationSet(this, "Email", {
      configurationSetName: `facilecommerce-${slug}`,
      suppressionReasons: ses.SuppressionReasons.BOUNCES_AND_COMPLAINTS,
    })
    const identity = new ses.EmailIdentity(this, "EmailDomain", {
      identity: ses.Identity.domain(domain),
      configurationSet,
      mailFromDomain,
      mailFromBehaviorOnMxFailure:
        ses.MailFromBehaviorOnMxFailure.USE_DEFAULT_VALUE,
    })

    const outputs = {
      SesDkim1Name: identity.dkimDnsTokenName1,
      SesDkim1Value: identity.dkimDnsTokenValue1,
      SesDkim2Name: identity.dkimDnsTokenName2,
      SesDkim2Value: identity.dkimDnsTokenValue2,
      SesDkim3Name: identity.dkimDnsTokenName3,
      SesDkim3Value: identity.dkimDnsTokenValue3,
      SesMailFromDomain: mailFromDomain,
      SesMailFromMx: `feedback-smtp.${this.region}.amazonses.com`,
    }
    for (const [id, value] of Object.entries(outputs)) {
      new CfnOutput(this, id, { value })
    }

    // Os mesmos valores no SSM, de onde o script da Cloudflare os lê: o usuário
    // de deploy já alcança /facilecommerce/*, e não as saídas desta stack. Ficam
    // fora de /facilecommerce/${slug}/, que vai para o .env do backend.
    const { dnsParameterPrefix } = legacyNames(store)
    const dnsParameters = {
      "ses-dkim-1-name": outputs.SesDkim1Name,
      "ses-dkim-1-value": outputs.SesDkim1Value,
      "ses-dkim-2-name": outputs.SesDkim2Name,
      "ses-dkim-2-value": outputs.SesDkim2Value,
      "ses-dkim-3-name": outputs.SesDkim3Name,
      "ses-dkim-3-value": outputs.SesDkim3Value,
      "ses-mail-from": outputs.SesMailFromDomain,
      "ses-mail-from-mx": outputs.SesMailFromMx,
    }
    for (const [name, stringValue] of Object.entries(dnsParameters)) {
      new ssm.StringParameter(this, name, {
        parameterName: `${dnsParameterPrefix}/${name}`,
        stringValue,
      })
    }

    // O envio com conjunto de configuração é autorizado na identidade e no
    // conjunto. No sandbox do SES o IAM exige também a identidade de cada
    // destinatário, por isso identity/*. Quem restringe o remetente é a
    // condição, que olha só o endereço, sem o nome de exibição.
    new iam.Policy(this, "EmailAccess", {
      policyName: `facilecommerce-${slug}-email`,
      roles: [instanceRole],
      statements: [
        new iam.PolicyStatement({
          actions: ["ses:SendEmail", "ses:SendRawEmail"],
          resources: [
            this.formatArn({
              service: "ses",
              resource: "identity",
              resourceName: "*",
            }),
            this.formatArn({
              service: "ses",
              resource: "configuration-set",
              resourceName: configurationSet.configurationSetName,
            }),
          ],
          conditions: { StringEquals: { "ses:FromAddress": emailFrom } },
        }),
      ],
    })

    return {
      EMAIL_FROM: emailFrom,
      EMAIL_OWNER_TO: email.ownerTo,
      SES_REGION: this.region,
      SES_CONFIGURATION_SET: configurationSet.configurationSetName,
    }
  }
}
