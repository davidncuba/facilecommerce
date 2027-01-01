import { Stack } from "aws-cdk-lib"
import { Template } from "aws-cdk-lib/assertions"

// Propriedade que guarda o nome físico de cada tipo. Trocar o valor dela faz o
// CloudFormation substituir o recurso.
const NAME_PROPERTY: Record<string, string> = {
  "AWS::CloudWatch::Alarm": "AlarmName",
  "AWS::EC2::SecurityGroup": "GroupName",
  "AWS::ECR::Repository": "RepositoryName",
  "AWS::IAM::Policy": "PolicyName",
  "AWS::IAM::Role": "RoleName",
  "AWS::Logs::LogGroup": "LogGroupName",
  "AWS::RDS::DBInstance": "DBInstanceIdentifier",
  "AWS::S3::Bucket": "BucketName",
  "AWS::SES::ConfigurationSet": "Name",
  "AWS::SES::EmailIdentity": "EmailIdentity",
  "AWS::SNS::Topic": "TopicName",
  "AWS::SSM::Parameter": "Name",
  "AWS::SecretsManager::Secret": "Name",
}

export type ResourceName = { id: string; type: string; name: unknown }

/** IDs lógicos, tipos e nomes físicos da stack, em ordem de ID. */
export function resourceNames(stack: Stack): ResourceName[] {
  const resources = Template.fromStack(stack).toJSON().Resources as Record<
    string,
    { Type: string; Properties?: Record<string, unknown> }
  >
  return Object.entries(resources)
    .map(([id, resource]) => {
      const property = NAME_PROPERTY[resource.Type]
      return {
        id,
        type: resource.Type,
        name: property ? (resource.Properties?.[property] ?? null) : null,
      }
    })
    .sort((a, b) => a.id.localeCompare(b.id))
}
