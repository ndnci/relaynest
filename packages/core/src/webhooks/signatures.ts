import { createHmac } from 'node:crypto'
import { safeEqual } from '../crypto/tokens.js'

export class SignatureError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SignatureError'
  }
}

/** Verifies a Svix-signed webhook (Resend). Secret format: `whsec_<base64>`. */
export function verifySvixSignature(input: {
  secret: string
  id: string | undefined
  timestamp: string | undefined
  signature: string | undefined
  rawBody: Buffer | string
  toleranceSeconds?: number
  now?: Date
}): void {
  const { id, timestamp, signature } = input
  if (!id || !timestamp || !signature) throw new SignatureError('Missing Svix signature headers')
  const ts = Number(timestamp)
  const now = Math.floor((input.now ?? new Date()).getTime() / 1000)
  if (!Number.isFinite(ts) || Math.abs(now - ts) > (input.toleranceSeconds ?? 300)) {
    throw new SignatureError('Webhook timestamp outside tolerance window')
  }
  const key = Buffer.from(input.secret.replace(/^whsec_/, ''), 'base64')
  const expected = createHmac('sha256', key)
    .update(`${id}.${timestamp}.${Buffer.isBuffer(input.rawBody) ? input.rawBody.toString('utf8') : input.rawBody}`)
    .digest('base64')
  const valid = signature
    .split(' ')
    .map((part) => part.split(','))
    .some(([version, sig]) => version === 'v1' && sig !== undefined && safeEqual(sig, expected))
  if (!valid) throw new SignatureError('Invalid Svix signature')
}

/** Verifies a Mailgun webhook signature: HMAC-SHA256(signingKey, timestamp + token). */
export function verifyMailgunSignature(input: {
  signingKey: string
  timestamp: string | undefined
  token: string | undefined
  signature: string | undefined
  toleranceSeconds?: number
  now?: Date
}): void {
  const { timestamp, token, signature } = input
  if (!timestamp || !token || !signature) throw new SignatureError('Missing Mailgun signature fields')
  const now = Math.floor((input.now ?? new Date()).getTime() / 1000)
  if (Math.abs(now - Number(timestamp)) > (input.toleranceSeconds ?? 900)) {
    throw new SignatureError('Mailgun timestamp outside tolerance window')
  }
  const expected = createHmac('sha256', input.signingKey).update(timestamp + token).digest('hex')
  if (!safeEqual(expected, signature)) throw new SignatureError('Invalid Mailgun signature')
}

/**
 * Relaynest's own HMAC scheme for generic webhooks and the Cloudflare Email Worker:
 * header `x-relaynest-signature: t=<unix>,v1=<hex hmac-sha256(secret, "<t>.<body>")>`.
 */
export function signRelaynestPayload(secret: string, body: Buffer | string, timestamp = Math.floor(Date.now() / 1000)): string {
  const mac = createHmac('sha256', secret).update(`${timestamp}.`).update(body).digest('hex')
  return `t=${timestamp},v1=${mac}`
}

export function verifyRelaynestSignature(input: {
  secret: string
  header: string | undefined
  rawBody: Buffer
  toleranceSeconds?: number
  now?: Date
}): void {
  if (!input.header) throw new SignatureError('Missing x-relaynest-signature header')
  const parts = Object.fromEntries(input.header.split(',').map((p) => p.trim().split('=') as [string, string]))
  const ts = Number(parts.t)
  const now = Math.floor((input.now ?? new Date()).getTime() / 1000)
  if (!Number.isFinite(ts) || Math.abs(now - ts) > (input.toleranceSeconds ?? 300)) {
    throw new SignatureError('Signature timestamp outside tolerance window')
  }
  const expected = createHmac('sha256', input.secret).update(`${ts}.`).update(input.rawBody).digest('hex')
  if (!parts.v1 || !safeEqual(expected, parts.v1)) throw new SignatureError('Invalid signature')
}

/** Validates HTTP Basic credentials embedded in provider webhook URLs (Postmark, Brevo). */
export function verifyBasicAuth(header: string | undefined, username: string, password: string): void {
  if (!header?.startsWith('Basic ')) throw new SignatureError('Missing basic authentication')
  const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8')
  const expected = `${username}:${password}`
  if (!safeEqual(decoded, expected)) throw new SignatureError('Invalid basic authentication')
}

export function verifyBearerToken(header: string | undefined, token: string): void {
  if (!header?.startsWith('Bearer ')) throw new SignatureError('Missing bearer token')
  if (!safeEqual(header.slice(7), token)) throw new SignatureError('Invalid bearer token')
}
