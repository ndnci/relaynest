import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'

const BASE62 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'

export function randomString(length: number, alphabet = BASE62): string {
  let out = ''
  for (let i = 0; i < length; i++) out += alphabet[randomInt(alphabet.length)]
  return out
}

/**
 * Generates an opaque API token: `<prefix>_<publicId>_<secret>`.
 * Only the SHA-256 of the full token is stored; `publicId` allows lookup and display.
 */
export function generateApiToken(prefix: string): { token: string; publicId: string; hash: string } {
  const publicId = randomString(10)
  const secret = randomString(40)
  const token = `${prefix}_${publicId}_${secret}`
  return { token, publicId, hash: sha256Hex(token) }
}

export function parseApiToken(token: string): { prefix: string; publicId: string } | null {
  const match = /^([a-z]+)_([A-Za-z0-9]{10})_([A-Za-z0-9]{40})$/.exec(token)
  if (!match) return null
  return { prefix: match[1]!, publicId: match[2]! }
}

export function sha256Hex(value: string | Buffer): string {
  return createHash('sha256').update(value).digest('hex')
}

export function safeEqual(a: string | Buffer, b: string | Buffer): boolean {
  const ba = Buffer.isBuffer(a) ? a : Buffer.from(a)
  const bb = Buffer.isBuffer(b) ? b : Buffer.from(b)
  if (ba.length !== bb.length) return false
  return timingSafeEqual(ba, bb)
}

/** Strong random password made of URL-safe characters. */
export function generatePassword(length = 32): string {
  return randomString(length, BASE62 + '-_')
}

export function randomHex(bytes = 32): string {
  return randomBytes(bytes).toString('hex')
}
