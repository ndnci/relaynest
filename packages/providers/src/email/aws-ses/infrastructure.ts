import type {
  S3Client} from '@aws-sdk/client-s3';
import {
  HeadBucketCommand,
  CreateBucketCommand,
  PutBucketPolicyCommand,
  PutPublicAccessBlockCommand,
  PutBucketLifecycleConfigurationCommand,
  PutBucketEncryptionCommand,
  type BucketLocationConstraint,
} from '@aws-sdk/client-s3'
import type { SNSClient} from '@aws-sdk/client-sns';
import { CreateTopicCommand, SetTopicAttributesCommand, SubscribeCommand } from '@aws-sdk/client-sns'
import type { SQSClient} from '@aws-sdk/client-sqs';
import { CreateQueueCommand, GetQueueAttributesCommand, GetQueueUrlCommand, SetQueueAttributesCommand } from '@aws-sdk/client-sqs'
import type {
  SESClient} from '@aws-sdk/client-ses';
import {
  DescribeActiveReceiptRuleSetCommand,
  CreateReceiptRuleSetCommand,
  CreateReceiptRuleCommand,
  UpdateReceiptRuleCommand,
  SetActiveReceiptRuleSetCommand,
  DescribeReceiptRuleCommand,
} from '@aws-sdk/client-ses'
import type {
  SESv2Client} from '@aws-sdk/client-sesv2';
import {
  CreateConfigurationSetCommand,
  CreateConfigurationSetEventDestinationCommand,
  GetConfigurationSetCommand,
} from '@aws-sdk/client-sesv2'
import type { STSClient} from '@aws-sdk/client-sts';
import { GetCallerIdentityCommand } from '@aws-sdk/client-sts'
import type { InboundInfrastructureInput, InfrastructurePlan, InfrastructureProvisioner } from '@relaynest/provider-contracts'
import { ProviderError } from '@relaynest/provider-contracts'
import { SES_RECEIVING_REGIONS, type SesConfig } from './config.js'
import { awsError } from './errors.js'

export interface SesInfraClients {
  s3: S3Client
  sns: SNSClient
  sqs: SQSClient
  sesV1: SESClient
  sesV2: SESv2Client
  sts: STSClient
}

function names(prefix: string, accountId: string, region: string) {
  const safe = prefix.toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 30)
  return {
    bucket: `${safe}-ses-ingress-${accountId}-${region}`.slice(0, 63),
    topic: `${safe}-ses-inbound`,
    queue: `${safe}-ses-inbound`,
    ruleSet: `${safe}-rules`,
    rule: `${safe}-inbound`,
    configurationSet: `${safe}-events`,
  }
}

/**
 * Plans and applies the AWS resources needed for SES receiving and delivery
 * events. Nothing is created without an explicit `apply` call made after the
 * user reviewed the plan. Existing resources are reused, never deleted.
 */
export class SesInfrastructure implements InfrastructureProvisioner {
  constructor(private readonly c: SesInfraClients, private readonly config: SesConfig) {}

  get region() {
    return this.config.receivingRegion ?? this.config.region
  }

  async #accountId() {
    const id = await this.c.sts.send(new GetCallerIdentityCommand({}))
    return id.Account!
  }

  async planInboundInfrastructure(input: InboundInfrastructureInput): Promise<InfrastructurePlan> {
    const warnings: string[] = []
    if (!SES_RECEIVING_REGIONS.includes(this.region)) {
      throw new ProviderError('aws-ses', 'unsupported', `SES email receiving is not available in ${this.region}. Choose a receiving region such as eu-west-1 or us-east-1.`)
    }
    try {
      const accountId = await this.#accountId()
      const n = names(input.namePrefix, accountId, this.region)
      const bucket = this.config.ingressBucket ?? n.bucket
      const bucketExists = await this.c.s3.send(new HeadBucketCommand({ Bucket: bucket })).then(() => true, () => false)
      const active = await this.c.sesV1.send(new DescribeActiveReceiptRuleSetCommand({}))
      const activeName = active.Metadata?.Name
      const ruleExists = active.Rules?.some((r) => r.Name === n.rule) ?? false
      const configSetName = this.config.configurationSetName ?? n.configurationSet
      const configSetExists = await this.c.sesV2.send(new GetConfigurationSetCommand({ ConfigurationSetName: configSetName })).then(() => true, () => false)
      if (activeName && activeName !== n.ruleSet) {
        warnings.push(`An active receipt rule set "${activeName}" already exists. Relaynest will add its rule to that set instead of replacing it.`)
      }
      if (this.config.region !== this.region) {
        warnings.push(`Sending uses ${this.config.region} while receiving uses ${this.region}. MX records must point to inbound-smtp.${this.region}.amazonaws.com.`)
      }
      warnings.push('Amazon S3, SNS and SQS usage is billed by AWS. Messages stay in the ingress bucket until Relaynest has stored them durably.')
      return {
        warnings,
        items: [
          { action: bucketExists ? 'reuse' : 'create', resourceType: 's3:bucket', name: bucket, description: 'Durable S3 ingress buffer where SES writes raw inbound messages (encrypted, private, 30-day safety expiry).', billable: true },
          { action: 'update', resourceType: 's3:bucket-policy', name: bucket, description: 'Allow ses.amazonaws.com to put objects, restricted to this account and receipt rule.', billable: false },
          { action: 'create', resourceType: 'sns:topic', name: n.topic, description: 'SNS topic notified by SES for every received message and delivery event.', billable: true },
          { action: 'create', resourceType: 'sqs:queue', name: n.queue, description: 'SQS queue (14-day retention) buffering notifications while Relaynest is offline.', billable: true },
          { action: 'create', resourceType: 'sns:subscription', name: `${n.topic} to ${n.queue}`, description: 'Subscribe the queue to the topic.', billable: false },
          { action: activeName ? 'reuse' : 'create', resourceType: 'ses:receipt-rule-set', name: activeName ?? n.ruleSet, description: activeName ? 'Existing active rule set.' : 'New receipt rule set, set as active.', billable: false },
          { action: ruleExists ? 'update' : 'create', resourceType: 'ses:receipt-rule', name: n.rule, description: `Receipt rule for ${input.domains.join(', ')} with spam/virus scanning and an S3 action.`, billable: false, details: { recipients: input.recipients ?? input.domains } },
          { action: configSetExists ? 'reuse' : 'create', resourceType: 'ses:configuration-set', name: configSetName, description: 'Configuration set publishing send, delivery, bounce and complaint events to the SNS topic.', billable: false },
        ],
      }
    } catch (error) {
      throw awsError(error)
    }
  }

  async applyInboundInfrastructure(input: InboundInfrastructureInput): Promise<{ resources: Record<string, string>; log: string[] }> {
    const log: string[] = []
    try {
      const accountId = await this.#accountId()
      const n = names(input.namePrefix, accountId, this.region)
      const bucket = this.config.ingressBucket ?? n.bucket
      const active = await this.c.sesV1.send(new DescribeActiveReceiptRuleSetCommand({}))
      const ruleSet = active.Metadata?.Name ?? n.ruleSet
      const ruleArn = `arn:aws:ses:${this.region}:${accountId}:receipt-rule-set/${ruleSet}:receipt-rule/${n.rule}`

      // 1. S3 ingress bucket
      const exists = await this.c.s3.send(new HeadBucketCommand({ Bucket: bucket })).then(() => true, () => false)
      if (!exists) {
        await this.c.s3.send(
          new CreateBucketCommand({
            Bucket: bucket,
            CreateBucketConfiguration: this.region === 'us-east-1' ? undefined : { LocationConstraint: this.region as BucketLocationConstraint },
          })
        )
        log.push(`Created S3 bucket ${bucket}`)
      }
      await this.c.s3.send(new PutPublicAccessBlockCommand({ Bucket: bucket, PublicAccessBlockConfiguration: { BlockPublicAcls: true, IgnorePublicAcls: true, BlockPublicPolicy: true, RestrictPublicBuckets: true } }))
      await this.c.s3.send(new PutBucketEncryptionCommand({ Bucket: bucket, ServerSideEncryptionConfiguration: { Rules: [{ ApplyServerSideEncryptionByDefault: { SSEAlgorithm: 'AES256' } }] } }))
      await this.c.s3.send(
        new PutBucketLifecycleConfigurationCommand({
          Bucket: bucket,
          LifecycleConfiguration: { Rules: [{ ID: 'relaynest-ingress-safety-expiry', Status: 'Enabled', Filter: { Prefix: this.config.ingressPrefix }, Expiration: { Days: 30 } }] },
        })
      )
      await this.c.s3.send(
        new PutBucketPolicyCommand({
          Bucket: bucket,
          Policy: JSON.stringify({
            Version: '2012-10-17',
            Statement: [
              {
                Sid: 'AllowSESPuts',
                Effect: 'Allow',
                Principal: { Service: 'ses.amazonaws.com' },
                Action: 's3:PutObject',
                Resource: `arn:aws:s3:::${bucket}/*`,
                Condition: { StringEquals: { 'AWS:SourceAccount': accountId, 'AWS:SourceArn': ruleArn } },
              },
            ],
          }),
        })
      )
      log.push('Applied bucket encryption, public access block, lifecycle and SES write policy')

      // 2. SNS topic
      const topic = await this.c.sns.send(new CreateTopicCommand({ Name: n.topic }))
      const topicArn = topic.TopicArn!
      await this.c.sns.send(
        new SetTopicAttributesCommand({
          TopicArn: topicArn,
          AttributeName: 'Policy',
          AttributeValue: JSON.stringify({
            Version: '2012-10-17',
            Statement: [
              { Sid: 'AllowOwner', Effect: 'Allow', Principal: { AWS: `arn:aws:iam::${accountId}:root` }, Action: ['SNS:Publish', 'SNS:Subscribe', 'SNS:GetTopicAttributes'], Resource: topicArn },
              { Sid: 'AllowSESPublish', Effect: 'Allow', Principal: { Service: 'ses.amazonaws.com' }, Action: 'SNS:Publish', Resource: topicArn, Condition: { StringEquals: { 'AWS:SourceAccount': accountId } } },
            ],
          }),
        })
      )
      log.push(`SNS topic ready: ${topicArn}`)

      // 3. SQS queue
      let queueUrl: string
      try {
        queueUrl = (await this.c.sqs.send(new GetQueueUrlCommand({ QueueName: n.queue }))).QueueUrl!
      } catch {
        queueUrl = (await this.c.sqs.send(new CreateQueueCommand({ QueueName: n.queue, Attributes: { MessageRetentionPeriod: '1209600', VisibilityTimeout: '300', ReceiveMessageWaitTimeSeconds: '20', SqsManagedSseEnabled: 'true' } }))).QueueUrl!
        log.push(`Created SQS queue ${n.queue}`)
      }
      const attrs = await this.c.sqs.send(new GetQueueAttributesCommand({ QueueUrl: queueUrl, AttributeNames: ['QueueArn'] }))
      const queueArn = attrs.Attributes!.QueueArn!
      await this.c.sqs.send(
        new SetQueueAttributesCommand({
          QueueUrl: queueUrl,
          Attributes: {
            Policy: JSON.stringify({
              Version: '2012-10-17',
              Statement: [{ Sid: 'AllowSNS', Effect: 'Allow', Principal: { Service: 'sns.amazonaws.com' }, Action: 'sqs:SendMessage', Resource: queueArn, Condition: { ArnEquals: { 'aws:SourceArn': topicArn } } }],
            }),
          },
        })
      )
      await this.c.sns.send(new SubscribeCommand({ TopicArn: topicArn, Protocol: 'sqs', Endpoint: queueArn }))
      log.push('Subscribed SQS queue to SNS topic')

      // 4. Receipt rule set + rule
      if (!active.Metadata?.Name) {
        await this.c.sesV1.send(new CreateReceiptRuleSetCommand({ RuleSetName: ruleSet })).catch((e) => {
          if (!/AlreadyExists/.test((e as Error).name)) throw e
        })
        await this.c.sesV1.send(new SetActiveReceiptRuleSetCommand({ RuleSetName: ruleSet }))
        log.push(`Created and activated receipt rule set ${ruleSet}`)
      }
      const rule = {
        Name: n.rule,
        Enabled: true,
        ScanEnabled: true,
        TlsPolicy: 'Optional' as const,
        Recipients: input.recipients ?? input.domains,
        Actions: [{ S3Action: { BucketName: bucket, ObjectKeyPrefix: this.config.ingressPrefix, TopicArn: topicArn } }],
      }
      const ruleExists = await this.c.sesV1.send(new DescribeReceiptRuleCommand({ RuleSetName: ruleSet, RuleName: n.rule })).then(() => true, () => false)
      if (ruleExists) {
        await this.c.sesV1.send(new UpdateReceiptRuleCommand({ RuleSetName: ruleSet, Rule: rule }))
        log.push(`Updated receipt rule ${n.rule}`)
      } else {
        await this.c.sesV1.send(new CreateReceiptRuleCommand({ RuleSetName: ruleSet, Rule: rule }))
        log.push(`Created receipt rule ${n.rule}`)
      }

      // 5. Configuration set for delivery events (sending region)
      const configSetName = this.config.configurationSetName ?? n.configurationSet
      const configSetExists = await this.c.sesV2.send(new GetConfigurationSetCommand({ ConfigurationSetName: configSetName })).then(() => true, () => false)
      if (!configSetExists) {
        await this.c.sesV2.send(new CreateConfigurationSetCommand({ ConfigurationSetName: configSetName }))
        if (this.config.region === this.region) {
          await this.c.sesV2.send(
            new CreateConfigurationSetEventDestinationCommand({
              ConfigurationSetName: configSetName,
              EventDestinationName: 'relaynest-sns',
              EventDestination: { Enabled: true, MatchingEventTypes: ['SEND', 'DELIVERY', 'BOUNCE', 'COMPLAINT', 'REJECT', 'DELIVERY_DELAY'], SnsDestination: { TopicArn: topicArn } },
            })
          )
        } else {
          log.push('Event destination skipped: SNS topic must be in the sending region; create a topic there to receive delivery events.')
        }
        log.push(`Created configuration set ${configSetName}`)
      }

      return {
        resources: { ingressBucket: bucket, topicArn, sqsQueueUrl: queueUrl, ruleSet, rule: n.rule, configurationSetName: configSetName },
        log,
      }
    } catch (error) {
      throw awsError(error)
    }
  }
}
