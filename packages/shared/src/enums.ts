/** Kinds of provider connections Relaynest can manage. */
export const PROVIDER_KINDS = ['email', 'storage', 'dns', 'mailbox'] as const
export type ProviderKind = (typeof PROVIDER_KINDS)[number]

export const PROVIDER_STATUSES = ['unknown', 'healthy', 'degraded', 'failing'] as const
export type ProviderStatus = (typeof PROVIDER_STATUSES)[number]

/** What an email identity is allowed to do. */
export const IDENTITY_MODES = ['send_receive', 'send_only', 'receive_only', 'disabled'] as const
export type IdentityMode = (typeof IDENTITY_MODES)[number]

export const DOMAIN_STATUSES = ['pending', 'verifying', 'verified', 'failed'] as const
export type DomainStatus = (typeof DOMAIN_STATUSES)[number]

export const DNS_RECORD_STATUSES = ['pending', 'valid', 'invalid', 'conflict'] as const
export type DnsRecordStatus = (typeof DNS_RECORD_STATUSES)[number]

export const DNS_RECORD_PURPOSES = [
  'verification',
  'dkim',
  'spf',
  'dmarc',
  'mx',
  'mail_from_mx',
  'mail_from_spf',
  'return_path',
  'tracking',
  'other',
] as const
export type DnsRecordPurpose = (typeof DNS_RECORD_PURPOSES)[number]

export const MESSAGE_DIRECTIONS = ['inbound', 'outbound'] as const
export type MessageDirection = (typeof MESSAGE_DIRECTIONS)[number]

/** Outbound delivery lifecycle. `delivered` is only set from provider events. */
export const OUTBOUND_STATUSES = [
  'scheduled',
  'queued',
  'sending',
  'sent',
  'delivered',
  'deferred',
  'bounced',
  'complained',
  'rejected',
  'failed',
] as const
export type OutboundStatus = (typeof OUTBOUND_STATUSES)[number]

export const INBOUND_STATUSES = ['received', 'quarantined'] as const
export type InboundStatus = (typeof INBOUND_STATUSES)[number]

export const INCOMING_EVENT_STATUSES = [
  'pending',
  'processing',
  'processed',
  'ignored',
  'failed',
  'dead',
] as const
export type IncomingEventStatus = (typeof INCOMING_EVENT_STATUSES)[number]

export const SMTP_CREDENTIAL_TYPES = ['gateway', 'native'] as const
export type SmtpCredentialType = (typeof SMTP_CREDENTIAL_TYPES)[number]

export const SMTP_CREDENTIAL_STATUSES = ['active', 'revoked'] as const
export type SmtpCredentialStatus = (typeof SMTP_CREDENTIAL_STATUSES)[number]

export const WORKSPACE_ROLES = ['owner', 'admin', 'operator', 'viewer'] as const
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number]

export const ROUTING_RULE_MATCH_TYPES = ['exact', 'local_part_prefix', 'regex', 'catch_all'] as const
export type RoutingRuleMatchType = (typeof ROUTING_RULE_MATCH_TYPES)[number]

export const MAILBOX_BACKENDS = ['relaynest', 'external'] as const
export type MailboxBackend = (typeof MAILBOX_BACKENDS)[number]
