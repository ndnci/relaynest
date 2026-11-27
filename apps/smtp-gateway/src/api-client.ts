import type { SmtpAuthResult } from '@relaynest/shared'
import { config } from './config.js'

export class ApiUnavailableError extends Error {}
export class SubmissionRejectedError extends Error {
  constructor(message: string, readonly code: string) {
    super(message)
  }
}

async function call(path: string, body: unknown): Promise<Response> {
  try {
    return await fetch(`${config.apiUrl}/api/internal${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-relaynest-internal-token': config.internalToken },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    })
  } catch (error) {
    throw new ApiUnavailableError((error as Error).message)
  }
}

/** Authentication is decided by the API (same credential store and authorization layer as REST). */
export async function authenticate(username: string, password: string, ip: string): Promise<SmtpAuthResult | null> {
  const res = await call('/smtp/authenticate', { username, password, ip })
  if (res.status === 401 || res.status === 422) return null
  if (!res.ok) throw new ApiUnavailableError(`API returned ${res.status}`)
  return (await res.json()) as SmtpAuthResult
}

export async function submit(input: { credentialId: string; envelopeFrom: string; envelopeRecipients: string[]; raw: Buffer }) {
  const res = await call('/smtp/submit', { credentialId: input.credentialId, envelopeFrom: input.envelopeFrom, envelopeRecipients: input.envelopeRecipients, rawBase64: input.raw.toString('base64') })
  if (res.ok) return (await res.json()) as { messageId: string }
  const body = (await res.json().catch(() => ({}))) as { errors?: Array<{ code: string; message: string }> }
  const error = body.errors?.[0]
  if (res.status >= 500) throw new ApiUnavailableError(error?.message ?? `API returned ${res.status}`)
  throw new SubmissionRejectedError(error?.message ?? 'Message rejected', error?.code ?? 'rejected')
}
