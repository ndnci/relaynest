/** Response shapes of the Relaynest REST API used by the UI. */
import type { Scope } from '@relaynest/shared'

export interface SessionWorkspace {
  id: string
  name: string
  slug: string
  role: string
  scopes: Scope[]
}
export interface Session {
  user: { id: string; email: string; fullName: string | null; locale: string }
  workspaces: SessionWorkspace[]
}

export interface ConfigField {
  key: string
  type: 'string' | 'secret' | 'number' | 'boolean' | 'select' | 'url' | 'textarea'
  required: boolean
  default?: string | number | boolean
  options?: Array<{ value: string; label: string }>
  placeholder?: string
  showWhen?: { field: string; equals: Array<string | boolean> }
}

export interface ProviderDefinition {
  key: string
  kind: 'email' | 'storage' | 'dns' | 'mailbox'
  displayName: string
  maturity: 'stable' | 'beta'
  docsUrl: string
  description: string
  limitations: string[]
  configFields: ConfigField[]
  secretFields: string[]
}

export interface ProviderConnection {
  id: string
  kind: ProviderDefinition['kind']
  providerKey: string
  providerName: string
  maturity: string
  name: string
  config: Record<string, unknown>
  secrets: Record<string, boolean>
  status: 'unknown' | 'healthy' | 'degraded' | 'failing'
  healthMessage: string | null
  healthLatencyMs: number | null
  lastCheckedAt: string | null
  capabilities: Record<string, boolean>
  resources: Record<string, string>
  isDefault: boolean
  limitations: string[]
  endpoints?: WebhookEndpoint[]
}

export interface WebhookEndpoint {
  id: string
  providerConnectionId: string
  purpose: 'inbound' | 'events'
  url: string
  secretSource: 'relaynest' | 'provider'
  secret?: string
  enabled: boolean
  lastReceivedAt: string | null
  failureCount: number
}

export interface DnsRecord {
  id: string
  type: string
  name: string
  value: string
  priority: number | null
  purpose: string
  source: string
  status: 'pending' | 'valid' | 'invalid' | 'conflict'
  observed: string[]
  suggestedValue: string | null
  note: string | null
  required: boolean
  lastCheckedAt: string | null
}

export interface Finding {
  code: string
  severity: 'info' | 'warning' | 'critical'
  message: string
}

export interface Diagnostics {
  domain: string
  isSubdomain: boolean
  checkedAt: string
  nameservers: string[]
  nameserverZone: string | null
  mx: Array<{ exchange: string; priority: number }>
  spf: { records: string[]; lookups: number | null }
  dmarc: { record: string | null; policy: string | null }
  dkim: Array<{ selector: string; record: string }>
  detectedProviders: Array<{ id: string; name: string; source: string; evidence: string; hostsMailboxes: boolean }>
  findings: Finding[]
  hasExistingMailService: boolean
}

export interface SubdomainSuggestion {
  fqdn: string
  label: string
  available: boolean
  existingRecords: string[]
}

export interface Domain {
  id: string
  name: string
  isSubdomain: boolean
  status: 'pending' | 'verifying' | 'verified' | 'failed'
  emailProviderId: string | null
  receivingProviderId: string | null
  dnsProviderId: string | null
  providerDomainId: string | null
  mailFromDomain: string | null
  receivingEnabled: boolean
  catchAllEnabled: boolean
  catchAllMailboxId: string | null
  diagnostics: Diagnostics | null
  providerDetails: Record<string, unknown>
  lastCheckedAt: string | null
  verifiedAt: string | null
  createdAt: string
  records?: DnsRecord[]
}

export interface Alias {
  id: string
  address: string
  domainId: string
  identityId: string | null
  mailboxId: string | null
  forwardTo: string[]
  enabled: boolean
}

export interface Identity {
  id: string
  address: string
  displayName: string | null
  mode: 'send_receive' | 'send_only' | 'receive_only' | 'disabled'
  canSend: boolean
  canReceive: boolean
  domainId: string
  mailboxId: string | null
  sendingProviderId: string | null
  aliases?: Alias[]
  activeSmtpCredentials?: number
}

export interface Mailbox {
  id: string
  name: string
  description: string | null
  backend: 'relaynest' | 'external'
  mailboxProviderId: string | null
  externalId: string | null
  externalAddress: string | null
  syncState: { lastUid?: string; lastSyncAt?: string; lastError?: string | null; folder?: string }
  identities: Array<{ id: string; address: string; mode: string }>
  messageCount: number
  unreadCount: number
  provider: { key: string; name: string; capabilities: Record<string, boolean> | null; endpoints: { imap?: Endpoint; smtpSubmission?: Endpoint } | null } | null
}

export interface Endpoint {
  host: string
  port: number
  security: string
}

export interface RoutingRule {
  id: string
  domainId: string | null
  matchType: string
  pattern: string
  mailboxId: string
  priority: number
  enabled: boolean
}

export interface SmtpCredential {
  id: string
  identityId: string
  type: 'gateway' | 'native'
  name: string
  username: string
  providerConnectionId: string | null
  externalRef: string | null
  allowedSenders: string[]
  restriction: Record<string, unknown>
  endpoint: { host?: string; port?: number; security?: string; alternatePorts?: Array<{ port: number; security: string }> }
  status: 'active' | 'revoked'
  rateLimitPerHour: number
  lastUsedAt: string | null
  lastUsedIp: string | null
  rotatedAt: string | null
  revokedAt: string | null
  createdAt: string
}

export interface MessageSummary {
  id: string
  direction: 'inbound' | 'outbound'
  status: string
  mailboxId: string | null
  identityId: string | null
  threadId: string | null
  subject: string
  fromAddress: string | null
  fromName: string | null
  snippet: string
  hasAttachments: boolean
  isRead: boolean
  isArchived: boolean
  sizeBytes: number
  receivedAt: string | null
  sentAt: string | null
  scheduledAt: string | null
  createdAt: string
  to?: string[]
}

export interface MessageDetail extends MessageSummary {
  messageIdHeader: string | null
  inReplyTo: string | null
  references: string[]
  replyTo: string[]
  textBody: string | null
  html: string | null
  blockedRemoteResources: number
  headers: Array<{ name: string; value: string }>
  recipients: Array<{ kind: string; address: string; name: string | null; deliveryStatus: string | null; deliveryDetail: string | null }>
  attachments: Array<{ id: string; filename: string; contentType: string; sizeBytes: number; inline: boolean; contentId: string | null; sha256: string }>
  providerMessageId: string | null
  error: { code?: string; message: string } | null
  retryCount: number
  verdicts: Record<string, string>
  parseTruncated: boolean
  hasRaw: boolean
}

export interface Paginated<T> {
  data: T[]
  meta: { total: number; perPage: number; currentPage: number; lastPage: number }
}

export interface ApiToken {
  id: string
  name: string
  kind: 'mcp' | 'api'
  prefix: string
  scopes: Scope[]
  identityIds: string[] | null
  mailboxIds: string[] | null
  expiresAt: string | null
  revokedAt: string | null
  lastUsedAt: string | null
  lastUsedIp: string | null
  active: boolean
  createdAt: string
}

export interface AuditEntry {
  id: string
  action: string
  actorType: string
  actorId: string | null
  actorLabel: string | null
  targetType: string | null
  targetId: string | null
  metadata: Record<string, unknown>
  ip: string | null
  createdAt: string
}

export interface AiProviderDefinition {
  key: string
  displayName: string
  protocol: 'openai' | 'anthropic'
  defaultBaseUrl: string | null
  baseUrlRequired: boolean
  apiKeyRequired: boolean
  keyUrl: string | null
  docsUrl: string
}

export interface AiConnection {
  id: string
  providerKey: string
  providerName: string
  name: string
  baseUrl: string | null
  hasApiKey: boolean
  defaultModel: string | null
  isActive: boolean
  status: 'unknown' | 'healthy' | 'failing'
  statusMessage: string | null
  lastCheckedAt: string | null
}

export interface AiModel {
  id: string
  label: string
}

export interface AiStatus {
  state: 'ready' | 'no_provider' | 'no_active' | 'check_failed' | 'no_model'
  provider: { id: string; name: string; providerKey: string; model: string | null; statusMessage: string | null } | null
  canManage: boolean
  canChat: boolean
}
