export type ProviderErrorCode =
  | 'auth_failed'
  | 'permission_denied'
  | 'not_found'
  | 'conflict'
  | 'rate_limited'
  | 'unsupported'
  | 'invalid_config'
  | 'invalid_request'
  | 'network'
  | 'rejected'
  | 'unknown'

/**
 * Normalized error raised by every provider adapter. Core services only ever
 * inspect `code` and `retryable`, never provider-specific error shapes.
 */
export class ProviderError extends Error {
  readonly code: ProviderErrorCode
  readonly retryable: boolean
  readonly status?: number
  readonly providerKey: string

  constructor(
    providerKey: string,
    code: ProviderErrorCode,
    message: string,
    options: { retryable?: boolean; status?: number; cause?: unknown } = {}
  ) {
    super(message, { cause: options.cause })
    this.name = 'ProviderError'
    this.providerKey = providerKey
    this.code = code
    this.status = options.status
    this.retryable =
      options.retryable ?? (code === 'network' || code === 'rate_limited' || (options.status ?? 0) >= 500)
  }
}

/** Raised when a feature is not offered by the selected provider. */
export class UnsupportedFeatureError extends ProviderError {
  constructor(providerKey: string, feature: string) {
    super(providerKey, 'unsupported', `Provider "${providerKey}" does not support ${feature}`, {
      retryable: false,
    })
  }
}

/** Raised when a webhook signature or authentication check fails. */
export class WebhookVerificationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'WebhookVerificationError'
  }
}

/** Maps an HTTP status from a provider REST API to a normalized error code. */
export function codeFromHttpStatus(status: number): ProviderErrorCode {
  if (status === 401) return 'auth_failed'
  if (status === 403) return 'permission_denied'
  if (status === 404) return 'not_found'
  if (status === 409) return 'conflict'
  if (status === 422 || status === 400) return 'invalid_request'
  if (status === 429) return 'rate_limited'
  if (status >= 500) return 'network'
  return 'unknown'
}
