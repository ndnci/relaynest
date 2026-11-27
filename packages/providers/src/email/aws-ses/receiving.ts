import type { S3Client} from '@aws-sdk/client-s3';
import { GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3'
import type { SQSClient} from '@aws-sdk/client-sqs';
import { ReceiveMessageCommand, DeleteMessageCommand } from '@aws-sdk/client-sqs'
import type { EmailReceivingProvider, InboundEnvelope, QueueBatchItem, RequiredDnsRecord } from '@relaynest/provider-contracts'
import type { SesConfig } from './config.js'
import { awsError } from './errors.js'
import { parseSesQueueMessage } from './notifications.js'

/**
 * SES receiving: SES stores the raw message in the S3 ingress bucket and
 * publishes to SNS → SQS. Relaynest polls SQS, durably records the event, then
 * deletes the SQS message. The S3 object is only removed after the message is
 * stored in the final storage backend.
 */
export class SesReceiving implements EmailReceivingProvider {
  readonly mode = 'queue' as const

  constructor(
    private readonly s3: S3Client,
    private readonly sqs: SQSClient,
    private readonly config: SesConfig
  ) {}

  get receivingRegion(): string {
    return this.config.receivingRegion ?? this.config.region
  }

  requiredInboundDnsRecords(domain: string): RequiredDnsRecord[] {
    return [{ type: 'MX', name: domain, value: `inbound-smtp.${this.receivingRegion}.amazonaws.com`, priority: 10, purpose: 'mx' }]
  }

  async receiveQueueBatch(): Promise<QueueBatchItem[]> {
    if (!this.config.sqsQueueUrl) return []
    try {
      const result = await this.sqs.send(
        new ReceiveMessageCommand({ QueueUrl: this.config.sqsQueueUrl, MaxNumberOfMessages: 10, WaitTimeSeconds: 20, VisibilityTimeout: 300 })
      )
      return (result.Messages ?? []).map((message) => {
        let parsed: ReturnType<typeof parseSesQueueMessage>
        try {
          parsed = parseSesQueueMessage(message.Body ?? '{}')
        } catch {
          parsed = { envelope: null, deliveryEvents: [] }
        }
        return {
          envelope: parsed.envelope,
          deliveryEvents: parsed.deliveryEvents,
          rawBody: message.Body ?? '',
          acknowledge: async () => {
            await this.sqs.send(new DeleteMessageCommand({ QueueUrl: this.config.sqsQueueUrl!, ReceiptHandle: message.ReceiptHandle! }))
          },
        }
      })
    } catch (error) {
      throw awsError(error)
    }
  }

  async fetchRawMessage(envelope: InboundEnvelope): Promise<Buffer> {
    const ref = envelope.fetchRef as { bucket: string; key: string }
    try {
      const object = await this.s3.send(new GetObjectCommand({ Bucket: ref.bucket, Key: ref.key }))
      const bytes = await object.Body!.transformToByteArray()
      return Buffer.from(bytes)
    } catch (error) {
      throw awsError(error)
    }
  }

  async releaseRawMessage(envelope: InboundEnvelope): Promise<void> {
    if (!this.config.deleteFromIngressAfterStore) return
    const ref = envelope.fetchRef as { bucket: string; key: string }
    try {
      await this.s3.send(new DeleteObjectCommand({ Bucket: ref.bucket, Key: ref.key }))
    } catch (error) {
      throw awsError(error)
    }
  }
}
