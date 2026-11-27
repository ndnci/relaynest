import type { HealthCheckResult, RequiredDnsRecord, WebhookRequest } from './common.js'

/**
 * Declared capabilities of an email provider. The UI and core services rely on
 * these flags; adapters must never claim a capability they cannot honour.
 */
export interface EmailProviderCapabilities {
  canSend: boolean
  canReceive: boolean
  supportsRawMimeSend: boolean
  supportsScheduledSend: boolean
  supportsInboundWebhooks: boolean
  supportsInboundQueue: boolean
  supportsInboundRawMime: boolean
  supportsNativeSmtp: boolean
  supportsScopedSmtpCredentials: boolean
  supportsDomainVerification: boolean
  supportsDnsManagement: boolean
  supportsDeliveryEvents: boolean
  supportsBounceEvents: boolean
  supportsMailboxAccess: boolean
  supportsSendingStatistics: boolean
  supportsInfrastructureProvisioning: boolean
}

export interface OutboundAttachment {
  filename: string
  contentType: string
  content: Buffer
  contentId?: string
  inline?: boolean
}

export interface OutboundEmail {
  from: string
  to: string[]
  cc: string[]
  bcc: string[]
  replyTo: string[]
  subject: string
  text?: string
  html?: string
  headers: Record<string, string>
  messageId: string
  attachments: OutboundAttachment[]
  /** Complete RFC 5322 message including attachments, built by Relaynest. */
  rawMime: Buffer
  /** Envelope recipients (to + cc + bcc). */
  envelopeRecipients: string[]
  /** Relaynest outbound message id, useful for provider tags/metadata. */
  relaynestMessageId: string
  scheduledAt?: Date
}

export interface SendResult {
  providerMessageId: string
  /** True when the provider scheduled the message instead of sending it now. */
  scheduled?: boolean
}

export interface EmailSendingProvider {
  send(message: OutboundEmail): Promise<SendResult>
}

export interface DomainRegistration {
  providerDomainId: string
  status: 'pending' | 'verified' | 'failed'
  records: RequiredDnsRecord[]
  details?: Record<string, unknown>
}

export interface DomainOptions {
  /** Custom MAIL FROM / return-path subdomain (e.g. `bounce.example.com`). */
  mailFromDomain?: string
  enableReceiving?: boolean
}

export interface DomainVerificationProvider {
  registerDomain(domain: string, options: DomainOptions): Promise<DomainRegistration>
  getDomain(domain: string, providerDomainId: string): Promise<DomainRegistration>
  verifyDomain(domain: string, providerDomainId: string): Promise<DomainRegistration>
  removeDomain?(domain: string, providerDomainId: string): Promise<void>
}

export interface SmtpEndpoint {
  host: string
  port: number
  security: 'starttls' | 'tls' | 'none'
  alternatePorts?: Array<{ port: number; security: 'starttls' | 'tls' }>
}

export interface ScopedSmtpCredential {
  username: string
  password: string
  /** Provider-side reference (e.g. IAM user name) used for rotation/revocation. */
  externalRef: string
  endpoint: SmtpEndpoint
  /** Description of the restriction applied (e.g. IAM policy JSON). */
  restriction: Record<string, unknown>
}

export interface SmtpCredentialProvider {
  getSmtpEndpoint(): SmtpEndpoint
  provisionScopedCredential(input: {
    credentialName: string
    allowedFromAddresses: string[]
    identityDomain: string
  }): Promise<ScopedSmtpCredential>
  rotateScopedCredential(externalRef: string): Promise<ScopedSmtpCredential>
  revokeScopedCredential(externalRef: string): Promise<void>
}

export type DeliveryEventType =
  | 'sent'
  | 'delivered'
  | 'deferred'
  | 'bounced'
  | 'complained'
  | 'rejected'
  | 'failed'
  | 'opened'
  | 'clicked'

export interface DeliveryEvent {
  /** Provider event id, used for idempotency. */
  externalEventId: string
  providerMessageId: string
  type: DeliveryEventType
  recipient?: string
  occurredAt: Date
  bounceType?: 'permanent' | 'transient' | 'undetermined'
  description?: string
  raw: unknown
}

export interface DeliveryEventProvider {
  /** Verifies authenticity and parses a delivery/bounce webhook. */
  parseDeliveryWebhook(request: WebhookRequest, secret: string | undefined): Promise<DeliveryEvent[]>
}

/** A received message reference produced by a receiving adapter. */
export interface InboundEnvelope {
  /** Provider id of the inbound message; used as idempotency key. */
  externalId: string
  recipients: string[]
  sender?: string
  /** Raw MIME when already available in the webhook payload. */
  rawMime?: Buffer
  /** Opaque reference allowing `fetchRawMessage` to download the message later. */
  fetchRef?: Record<string, unknown>
  receivedAt: Date
  verdicts?: Record<string, string>
}

export interface InboundRouteSetup {
  domain: string
  webhookUrl: string
  /** Shared secret Relaynest generated for this endpoint. */
  webhookSecret: string
}

export interface EmailReceivingProvider {
  /** How messages reach Relaynest. */
  mode: 'webhook' | 'queue'
  requiredInboundDnsRecords(domain: string): RequiredDnsRecord[]
  /** Verifies a webhook request; throws WebhookVerificationError on failure. */
  verifyInboundWebhook?(request: WebhookRequest, secret: string): Promise<void>
  parseInboundWebhook?(request: WebhookRequest): Promise<InboundEnvelope[]>
  /** Downloads the raw MIME for an envelope that only carries a reference. */
  fetchRawMessage?(envelope: InboundEnvelope): Promise<Buffer>
  /** Deletes a message from a provider-side buffer once Relaynest stored it durably. */
  releaseRawMessage?(envelope: InboundEnvelope): Promise<void>
  /** Configures the provider so that mail for `domain` is posted to the webhook. */
  configureInboundRoute?(setup: InboundRouteSetup): Promise<{
    externalRef: string
    /** Secret issued by the provider (e.g. a webhook signing secret) that replaces Relaynest's. */
    providerSecret?: string
    notes?: string[]
  }>
  /** Explains how to route inbound mail when it cannot be configured through the API. */
  inboundSetupInstructions?(setup: InboundRouteSetup): string[]
  /** Queue-based receivers (SES/SQS): receive a batch of notifications. */
  receiveQueueBatch?(): Promise<QueueBatchItem[]>
}

export interface QueueBatchItem {
  envelope: InboundEnvelope | null
  /** Must be called only after the envelope is durably persisted. */
  acknowledge(): Promise<void>
  /** Delivery or bounce events carried on the same queue (SES). */
  deliveryEvents?: DeliveryEvent[]
  rawBody: string
}

export interface SendingQuota {
  max24HourSend: number
  sentLast24Hours: number
  maxSendRate: number
}

export interface SendingStatistics {
  points: Array<{ timestamp: string; deliveryAttempts: number; bounces: number; complaints: number; rejects: number }>
}

export interface EmailStatisticsProvider {
  getSendingQuota(): Promise<SendingQuota>
  getSendingStatistics(): Promise<SendingStatistics>
}

/** A connected email provider instance; sub-interfaces are present only when supported. */
export interface EmailProvider {
  readonly key: string
  readonly capabilities: EmailProviderCapabilities
  healthCheck(): Promise<HealthCheckResult>
  sending?: EmailSendingProvider
  receiving?: EmailReceivingProvider
  domains?: DomainVerificationProvider
  smtp?: SmtpCredentialProvider
  events?: DeliveryEventProvider
  statistics?: EmailStatisticsProvider
  /** Provider-specific infrastructure planner (e.g. AWS resources). */
  infrastructure?: InfrastructureProvisioner
}

export interface InfrastructurePlanItem {
  action: 'create' | 'update' | 'reuse'
  resourceType: string
  name: string
  description: string
  billable: boolean
  details?: Record<string, unknown>
}

export interface InfrastructurePlan {
  items: InfrastructurePlanItem[]
  warnings: string[]
}

export interface InfrastructureProvisioner {
  planInboundInfrastructure(input: InboundInfrastructureInput): Promise<InfrastructurePlan>
  applyInboundInfrastructure(input: InboundInfrastructureInput): Promise<{
    resources: Record<string, string>
    log: string[]
  }>
}

export interface InboundInfrastructureInput {
  domains: string[]
  recipients?: string[]
  namePrefix: string
}
