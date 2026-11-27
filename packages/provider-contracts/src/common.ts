import type { z } from 'zod'

export type ProviderKind = 'email' | 'storage' | 'dns' | 'mailbox'
export type ProviderMaturity = 'stable' | 'beta'

/** Field descriptor used by the web UI to render a provider configuration form. */
export interface ConfigField {
  key: string
  type: 'string' | 'secret' | 'number' | 'boolean' | 'select' | 'url' | 'textarea'
  required: boolean
  default?: string | number | boolean
  options?: Array<{ value: string; label: string }>
  placeholder?: string
  /** Only show this field when another field has one of the given values. */
  showWhen?: { field: string; equals: Array<string | boolean> }
}

export interface HealthCheckResult {
  ok: boolean
  latencyMs: number
  message?: string
  details?: Record<string, unknown>
}

export interface Logger {
  debug(obj: unknown, msg?: string): void
  info(obj: unknown, msg?: string): void
  warn(obj: unknown, msg?: string): void
  error(obj: unknown, msg?: string): void
}

/** Runtime services injected into adapters by the host application. */
export interface ProviderContext {
  logger: Logger
  /** SSRF-guarded fetch. Adapters must use it instead of the global fetch. */
  fetch: typeof fetch
  /** Validates that a hostname is allowed as an outbound target (SSRF guard). */
  assertHostAllowed(host: string): Promise<void>
}

/**
 * Static description of a provider adapter. The registry exposes it to the UI,
 * and `create` builds an instance from validated, decrypted configuration.
 */
export interface ProviderDefinition<TConfig, TInstance> {
  key: string
  kind: ProviderKind
  displayName: string
  maturity: ProviderMaturity
  docsUrl: string
  description: string
  /** Human-readable limitations surfaced in the UI. */
  limitations: string[]
  configFields: ConfigField[]
  configSchema: z.ZodType<TConfig>
  /** Keys of configFields holding secrets; they are encrypted and never returned to clients. */
  secretFields: string[]
  create(config: TConfig, ctx: ProviderContext): TInstance
}

/** DNS record a provider requires for a domain. */
export interface RequiredDnsRecord {
  type: 'TXT' | 'CNAME' | 'MX'
  /** Fully qualified record name, without trailing dot. */
  name: string
  value: string
  priority?: number
  ttl?: number
  purpose:
    | 'verification'
    | 'dkim'
    | 'spf'
    | 'dmarc'
    | 'mx'
    | 'mail_from_mx'
    | 'mail_from_spf'
    | 'return_path'
    | 'tracking'
    | 'other'
  /** For SPF: the mechanism to merge into an existing record (e.g. `include:amazonses.com`). */
  spfMechanism?: string
  note?: string
}

/** Incoming HTTP request handed to webhook handlers. */
export interface WebhookRequest {
  headers: Record<string, string | undefined>
  rawBody: Buffer
  /** Parsed body for JSON or form payloads. */
  body: unknown
  /** Multipart files when the provider posts multipart/form-data. */
  files?: Record<string, Buffer>
  url: string
}
