import {
  ProviderError,
  codeFromHttpStatus,
  type EmailProviderCapabilities,
  type HealthCheckResult,
  type ProviderContext,
} from '@relaynest/provider-contracts'

export const NO_CAPABILITIES: EmailProviderCapabilities = {
  canSend: false,
  canReceive: false,
  supportsRawMimeSend: false,
  supportsScheduledSend: false,
  supportsInboundWebhooks: false,
  supportsInboundQueue: false,
  supportsInboundRawMime: false,
  supportsNativeSmtp: false,
  supportsScopedSmtpCredentials: false,
  supportsDomainVerification: false,
  supportsDnsManagement: false,
  supportsDeliveryEvents: false,
  supportsBounceEvents: false,
  supportsMailboxAccess: false,
  supportsSendingStatistics: false,
  supportsInfrastructureProvisioning: false,
}

export function capabilities(overrides: Partial<EmailProviderCapabilities>): EmailProviderCapabilities {
  return { ...NO_CAPABILITIES, ...overrides }
}

export interface JsonRequestOptions {
  method?: string
  headers?: Record<string, string>
  body?: unknown
  form?: URLSearchParams | FormData
  query?: Record<string, string | number | undefined>
  /** Status codes treated as success in addition to 2xx. */
  okStatuses?: number[]
}

/** Small REST client used by HTTP-based provider adapters; maps failures to ProviderError. */
export class RestClient {
  constructor(
    private readonly providerKey: string,
    private readonly baseUrl: string,
    private readonly ctx: ProviderContext,
    private readonly defaultHeaders: Record<string, string> = {}
  ) {}

  async request<T>(path: string, options: JsonRequestOptions = {}): Promise<T> {
    const response = await this.raw(path, options)
    const text = await response.text()
    if (!text) return undefined as T
    try {
      return JSON.parse(text) as T
    } catch {
      return text as T
    }
  }

  async raw(path: string, options: JsonRequestOptions = {}): Promise<Response> {
    const url = new URL(path.startsWith('http') ? path : `${this.baseUrl}${path}`)
    for (const [k, v] of Object.entries(options.query ?? {})) if (v !== undefined) url.searchParams.set(k, String(v))
    const headers: Record<string, string> = { Accept: 'application/json', ...this.defaultHeaders, ...options.headers }
    let body: RequestInit['body']
    if (options.form) body = options.form
    else if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json'
      body = JSON.stringify(options.body)
    }
    let response: Response
    try {
      response = await this.ctx.fetch(url, { method: options.method ?? 'GET', headers, body, signal: AbortSignal.timeout(30_000) })
    } catch (error) {
      throw new ProviderError(this.providerKey, 'network', `Request to ${url.host} failed: ${(error as Error).message}`, { cause: error })
    }
    if (!response.ok && !options.okStatuses?.includes(response.status)) {
      const detail = await response.text().catch(() => '')
      throw new ProviderError(
        this.providerKey,
        codeFromHttpStatus(response.status),
        `${options.method ?? 'GET'} ${url.pathname} returned ${response.status}: ${extractMessage(detail)}`,
        { status: response.status }
      )
    }
    return response
  }
}

function extractMessage(body: string): string {
  try {
    const json = JSON.parse(body) as Record<string, unknown>
    const candidates = [json.message, json.Message, json.error, (json.errors as Array<{ message?: string }> | undefined)?.[0]?.message]
    const found = candidates.find((c) => typeof c === 'string')
    if (found) return String(found).slice(0, 300)
  } catch {
    // not JSON
  }
  return body.slice(0, 300)
}

export async function timed(fn: () => Promise<string | undefined | void>): Promise<HealthCheckResult> {
  const start = Date.now()
  try {
    const message = await fn()
    return { ok: true, latencyMs: Date.now() - start, message: message ?? undefined }
  } catch (error) {
    return { ok: false, latencyMs: Date.now() - start, message: (error as Error).message }
  }
}

export function toBase64(buf: Buffer): string {
  return buf.toString('base64')
}

/** Converts `Name <addr>` lists into comma-separated header form. */
export function joinAddresses(list: string[]): string {
  return list.join(', ')
}

export function parseNameAddress(value: string): { email: string; name?: string } {
  const match = /^\s*"?([^"<]*)"?\s*<([^>]+)>\s*$/.exec(value)
  if (match) return { email: match[2]!.trim(), name: match[1]!.trim() || undefined }
  return { email: value.trim() }
}

export function header(request: { headers: Record<string, string | undefined> }, name: string): string | undefined {
  return request.headers[name.toLowerCase()]
}
