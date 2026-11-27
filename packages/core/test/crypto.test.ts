import { describe, expect, it } from 'vitest'
import { randomBytes } from 'node:crypto'
import { EnvelopeEncryptor, parseMasterKey, deriveSesSmtpPassword, generateApiToken, parseApiToken, sha256Hex, safeEqual } from '../src/index.js'

const key = (id: string) => ({ id, key: randomBytes(32) })

describe('EnvelopeEncryptor', () => {
  it('round-trips secrets and never exposes plaintext', () => {
    const enc = new EnvelopeEncryptor([key('k1')])
    const envelope = enc.encrypt('super-secret', 'provider:1')
    expect(JSON.stringify(envelope)).not.toContain('super-secret')
    expect(enc.decryptString(envelope, 'provider:1')).toBe('super-secret')
  })

  it('binds ciphertext to its context (AAD)', () => {
    const enc = new EnvelopeEncryptor([key('k1')])
    const envelope = enc.encrypt('x', 'provider:1')
    expect(() => enc.decrypt(envelope, 'provider:2')).toThrow()
  })

  it('detects tampering', () => {
    const enc = new EnvelopeEncryptor([key('k1')])
    const envelope = enc.encrypt('hello')
    const ct = Buffer.from(envelope.ct, 'base64')
    ct[0] = ct[0]! ^ 0xff
    expect(() => enc.decrypt({ ...envelope, ct: ct.toString('base64') })).toThrow()
  })

  it('supports key rotation', () => {
    const old = key('old')
    const fresh = key('new')
    const envelope = new EnvelopeEncryptor([old]).encrypt('rotate-me')
    const rotated = new EnvelopeEncryptor([fresh, old])
    expect(rotated.decryptString(envelope)).toBe('rotate-me')
    expect(rotated.needsRotation(envelope)).toBe(true)
  })

  it('rejects master keys of the wrong size', () => {
    expect(() => parseMasterKey('k', Buffer.alloc(16).toString('base64'))).toThrow(/32 bytes/)
    expect(parseMasterKey('k', 'a'.repeat(64)).key).toHaveLength(32)
  })
})

describe('deriveSesSmtpPassword', () => {
  it('produces a version-4 base64 password that is region specific', () => {
    const secret = 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY'
    const p1 = deriveSesSmtpPassword(secret, 'eu-west-3')
    const p2 = deriveSesSmtpPassword(secret, 'us-east-1')
    const bytes = Buffer.from(p1, 'base64')
    expect(bytes).toHaveLength(33)
    expect(bytes[0]).toBe(0x04)
    expect(p1).not.toBe(p2)
    expect(deriveSesSmtpPassword(secret, 'eu-west-3')).toBe(p1)
  })
})

describe('API tokens', () => {
  it('generates parseable tokens and stores only hashes', () => {
    const { token, publicId, hash } = generateApiToken('rn')
    expect(parseApiToken(token)).toEqual({ prefix: 'rn', publicId })
    expect(hash).toBe(sha256Hex(token))
    expect(hash).not.toContain(token)
    expect(parseApiToken('rn_bad')).toBeNull()
  })

  it('compares in constant time safely for different lengths', () => {
    expect(safeEqual('abc', 'abc')).toBe(true)
    expect(safeEqual('abc', 'abcd')).toBe(false)
  })
})
