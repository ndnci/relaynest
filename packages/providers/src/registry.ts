import type { DnsProvider, EmailProvider, MailboxProvider, ProviderDefinition, ProviderKind, StorageProvider } from '@relaynest/provider-contracts'
import { awsSesDefinition } from './email/aws-ses/index.js'
import { resendDefinition } from './email/resend/index.js'
import { mailgunDefinition } from './email/mailgun/index.js'
import { postmarkDefinition } from './email/postmark/index.js'
import { brevoDefinition } from './email/brevo/index.js'
import { cloudflareEmailDefinition } from './email/cloudflare/index.js'
import { genericSmtpDefinition } from './email/generic-smtp/index.js'
import { genericWebhookDefinition } from './email/generic-webhook/index.js'
import { localStorageDefinition } from './storage/local.js'
import { s3StorageDefinition, r2StorageDefinition, s3CompatibleStorageDefinition } from './storage/s3.js'
import { cloudflareDnsDefinition } from './dns/cloudflare.js'
import { route53DnsDefinition } from './dns/route53.js'
import { ovhDnsDefinition } from './dns/ovh.js'
import { manualDnsDefinition } from './dns/manual.js'
import { genericImapDefinition } from './mailbox/generic-imap.js'
import { stalwartDefinition } from './mailbox/stalwart.js'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyDefinition<T> = ProviderDefinition<any, T>

export const EMAIL_PROVIDERS: AnyDefinition<EmailProvider>[] = [
  awsSesDefinition,
  resendDefinition,
  mailgunDefinition,
  postmarkDefinition,
  brevoDefinition,
  cloudflareEmailDefinition,
  genericSmtpDefinition,
  genericWebhookDefinition,
]
export const STORAGE_PROVIDERS: AnyDefinition<StorageProvider>[] = [localStorageDefinition, s3StorageDefinition, r2StorageDefinition, s3CompatibleStorageDefinition]
export const DNS_PROVIDERS: AnyDefinition<DnsProvider>[] = [cloudflareDnsDefinition, route53DnsDefinition, ovhDnsDefinition, manualDnsDefinition]
export const MAILBOX_PROVIDERS: AnyDefinition<MailboxProvider>[] = [genericImapDefinition, stalwartDefinition]

export interface ProviderInstanceMap {
  email: EmailProvider
  storage: StorageProvider
  dns: DnsProvider
  mailbox: MailboxProvider
}

/**
 * Registry of all provider adapters. New providers are added here only; core
 * services look definitions up by kind + key and never import adapters directly.
 */
export class ProviderRegistry {
  readonly #defs = new Map<string, AnyDefinition<unknown>>()

  constructor(definitions: AnyDefinition<unknown>[] = [...EMAIL_PROVIDERS, ...STORAGE_PROVIDERS, ...DNS_PROVIDERS, ...MAILBOX_PROVIDERS]) {
    for (const def of definitions) this.register(def)
  }

  register(def: AnyDefinition<unknown>) {
    this.#defs.set(`${def.kind}:${def.key}`, def)
  }

  get<K extends ProviderKind>(kind: K, key: string): AnyDefinition<ProviderInstanceMap[K]> | undefined {
    return this.#defs.get(`${kind}:${key}`) as AnyDefinition<ProviderInstanceMap[K]> | undefined
  }

  list(kind?: ProviderKind): AnyDefinition<unknown>[] {
    return [...this.#defs.values()].filter((d) => !kind || d.kind === kind)
  }
}
