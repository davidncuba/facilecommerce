import { RemovalPolicy, Stack, StackProps, Tags } from "aws-cdk-lib"
import * as iam from "aws-cdk-lib/aws-iam"
import * as s3 from "aws-cdk-lib/aws-s3"
import * as ssm from "aws-cdk-lib/aws-ssm"
import { Construct } from "constructs"

import { INSTANCE_ROLE_NAME, SharedStack } from "./shared-stack"

export interface StoreStackProps extends StackProps {
  shared: SharedStack
  slug: "yespack"
}

/** O que é de uma loja só: o balde de arquivos e o acesso do servidor a ele. */
export class StoreStack extends Stack {
  constructor(scope: Construct, id: string, props: StoreStackProps) {
    super(scope, id, { ...props, tags: { project: "facilecommerce" } })
    Tags.of(this).add("project", "facilecommerce")
    const { shared, slug } = props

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
          allowedOrigins: [
            `https://homolog.${slug}.com.br`,
            `https://admin.${slug}.com.br`,
          ],
          allowedHeaders: ["*"],
        },
        // A importação de CSV do admin envia direto ao balde, com URL assinada.
        {
          allowedMethods: [s3.HttpMethods.PUT],
          allowedOrigins: [`https://admin.${slug}.com.br`],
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

    const parameters = {
      S3_FILE_BUCKET: bucket.bucketName,
      S3_FILE_URL: `https://${bucket.bucketName}.s3.${this.region}.amazonaws.com`,
    }
    for (const [name, stringValue] of Object.entries(parameters)) {
      new ssm.StringParameter(this, name, {
        parameterName: `/facilecommerce/${slug}/${name}`,
        stringValue,
      })
    }

    // A política fica nesta stack: um grant no papel criaria dependência
    // circular com a stack compartilhada. O papel é citado pelo nome, para não
    // haver referência entre stacks; a dependência só mantém a ordem.
    this.addStackDependency(shared)
    new iam.Policy(this, "FilesAccess", {
      policyName: `facilecommerce-${slug}-files`,
      roles: [
        iam.Role.fromRoleName(this, "InstanceRole", INSTANCE_ROLE_NAME),
      ],
      statements: [
        new iam.PolicyStatement({
          actions: ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
          resources: [bucket.arnForObjects("*")],
        }),
      ],
    })
  }
}
