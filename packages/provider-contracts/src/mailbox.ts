import type { HealthCheckResult } from './common.js'

export interface MailboxProviderCapabilities {
  provisionDomains: boolean
  provisionMailboxes: boolean
  manageAliases: boolean
  imapAccess: boolean
  smtpSubmission: boolean
  syncMessages: boolean
}

export interface ProtocolEndpoint {
  host: string
  port: number
  security: 'tls' | 'starttls' | 'none'
}

export interface MailboxEndpoints {
  imap?: ProtocolEndpoint
  smtpSubmission?: ProtocolEndpoint
}

export interface ProvisionedMailbox {
  externalId: string
  address: string
  username: string
}

export interface SyncedMessage {
  uid: string
  rawMime: Buffer
  receivedAt: Date
  flags: string[]
}

/**
 * Real mailbox servers (IMAP). Unlike email providers, these hold actual
 * mailboxes and can issue genuine IMAP credentials.
 */
export interface MailboxProvider {
  readonly key: string
  readonly capabilities: MailboxProviderCapabilities
  healthCheck(): Promise<HealthCheckResult>
  getEndpoints(): MailboxEndpoints
  ensureDomain?(domain: string): Promise<{ externalId: string }>
  createMailbox?(input: {
    address: string
    password: string
    displayName?: string
    aliases: string[]
  }): Promise<ProvisionedMailbox>
  setMailboxPassword?(externalId: string, password: string): Promise<void>
  setAliases?(externalId: string, aliases: string[]): Promise<void>
  deleteMailbox?(externalId: string): Promise<void>
  /** Fetches messages newer than `sinceUid` from a folder (generic IMAP sync). */
  fetchMessages?(input: { folder: string; sinceUid?: string; limit: number }): Promise<SyncedMessage[]>
  listFolders?(): Promise<string[]>
}
