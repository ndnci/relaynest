import { describe, expect, it } from 'vitest'
import { isPrivateAddress, assertHostAllowed, SsrfBlockedError, verifySvixSignature, verifyMailgunSignature, signRelaynestPayload, verifyRelaynestSignature, SignatureError, backoffDelay } from '../src/index.js'
import { createHmac } from 'node:crypto'

describe('SSRF guard', () => {
  it('classifies private and public addresses', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1']) {
      expect(isPrivateAddress(ip), ip).toBe(true)
    }
    for (const ip of ['1.1.1.1', '8.8.8.8', '2606:4700:4700::1111']) expect(isPrivateAddress(ip), ip).toBe(false)
  })
  it('blocks metadata endpoints and localhost unless allowed', async () => {
    await expect(assertHostAllowed('169.254.169.254', { allowPrivateNetworks: false })).rejects.toBeInstanceOf(SsrfBlockedError)
    await expect(assertHostAllowed('localhost', { allowPrivateNetworks: false })).rejects.toBeInstanceOf(SsrfBlockedError)
    await expect(assertHostAllowed('10.0.0.5', { allowPrivateNetworks: true })).resolves.toBeUndefined()
    await expect(assertHostAllowed('minio', { allowPrivateNetworks: false, allowedHosts: ['minio'] })).resolves.toBeUndefined()
  })
})

describe('webhook signatures', () => {
  it('verifies Svix signatures and rejects tampering', () => {
    const secret = 'whsec_' + Buffer.from('test-secret-key-123').toString('base64')
    const ts = String(Math.floor(Date.now() / 1000))
    const body = '{"type":"email.received"}'
    const sig = createHmac('sha256', Buffer.from('test-secret-key-123')).update(`msg_1.${ts}.${body}`).digest('base64')
    expect(() => verifySvixSignature({ secret, id: 'msg_1', timestamp: ts, signature: `v1,${sig}`, rawBody: body })).not.toThrow()
    expect(() => verifySvixSignature({ secret, id: 'msg_1', timestamp: ts, signature: `v1,${sig}`, rawBody: body + ' ' })).toThrow(SignatureError)
    expect(() => verifySvixSignature({ secret, id: 'msg_1', timestamp: String(Number(ts) - 3600), signature: `v1,${sig}`, rawBody: body })).toThrow(/tolerance/)
  })
  it('verifies Mailgun signatures', () => {
    const timestamp = String(Math.floor(Date.now() / 1000))
    const signature = createHmac('sha256', 'key').update(timestamp + 'tok').digest('hex')
    expect(() => verifyMailgunSignature({ signingKey: 'key', timestamp, token: 'tok', signature })).not.toThrow()
    expect(() => verifyMailgunSignature({ signingKey: 'other', timestamp, token: 'tok', signature })).toThrow(SignatureError)
  })
  it('verifies Relaynest HMAC signatures', () => {
    const body = Buffer.from('raw mime')
    const header = signRelaynestPayload('s3cret', body)
    expect(() => verifyRelaynestSignature({ secret: 's3cret', header, rawBody: body })).not.toThrow()
    expect(() => verifyRelaynestSignature({ secret: 'wrong', header, rawBody: body })).toThrow(SignatureError)
    expect(() => verifyRelaynestSignature({ secret: 's3cret', header: undefined, rawBody: body })).toThrow(/Missing/)
  })
})

describe('backoffDelay', () => {
  it('grows exponentially with jitter and is capped', () => {
    expect(backoffDelay(1, 1000, 60000, () => 0)).toBe(500)
    expect(backoffDelay(3, 1000, 60000, () => 1)).toBe(4000)
    expect(backoffDelay(30, 1000, 60000, () => 1)).toBe(60000)
  })
})
