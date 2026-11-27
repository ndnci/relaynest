import { ProviderError, type ProviderErrorCode } from '@relaynest/provider-contracts'

/** Normalizes AWS SDK v3 service exceptions. */
export function awsError(error: unknown, providerKey = 'aws-ses'): ProviderError {
  if (error instanceof ProviderError) return error
  const e = error as { name?: string; message?: string; $metadata?: { httpStatusCode?: number } }
  const status = e.$metadata?.httpStatusCode
  const name = e.name ?? 'Error'
  let code: ProviderErrorCode = 'unknown'
  if (/AccessDenied|UnauthorizedOperation|NotAuthorized/i.test(name)) code = 'permission_denied'
  else if (/InvalidClientTokenId|SignatureDoesNotMatch|UnrecognizedClient|ExpiredToken|InvalidAccessKeyId/i.test(name)) code = 'auth_failed'
  else if (/NotFound|NoSuch/i.test(name)) code = 'not_found'
  else if (/AlreadyExists|EntityAlreadyExists|BucketAlreadyOwnedByYou/i.test(name)) code = 'conflict'
  else if (/Throttl|TooManyRequests|LimitExceeded|SendingPaused/i.test(name)) code = 'rate_limited'
  else if (/MessageRejected|MailFromDomainNotVerified|AccountSuspended/i.test(name)) code = 'rejected'
  else if (/Validation|InvalidParameter|BadRequest/i.test(name)) code = 'invalid_request'
  else if ((status ?? 0) >= 500) code = 'network'
  return new ProviderError(providerKey, code, `${name}: ${e.message ?? 'AWS request failed'}`, { status, cause: error })
}
