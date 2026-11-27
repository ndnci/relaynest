import { describe, expect, it } from 'vitest'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHmac } from 'node:crypto'
import { signRelaynestPayload } from '@relaynest/core'
import type { ProviderContext } from '@relaynest/provider-contracts'
import {
  ProviderRegistry,
  parseSesQueueMessage,
  buildSmtpPolicy,
  LocalStorage,
  ovhSignature,
  genericWebhookDefinition,
  mailgunDefinition,
  postmarkDefinition,
  awsSesDefinition,
  genericSmtpDefinition,
} from '../src/index.js'

const ctx: ProviderContext = {
  logger: { debug() {}, info() {}, warn() {}, error() {} },
  fetch: (() => Promise.reject(new Error('network disabled in tests'))) as typeof fetch,
  assertHostAllowed: async () => {},
}

describe('registry', () => {
  it('exposes every provider family with declared limitations', () => {
    const registry = new ProviderRegistry()
    expect(registry.list('email').map((d) => d.key)).toEqual(['aws-ses', 'resend', 'mailgun', 'postmark', 'brevo', 'cloudflare', 'generic-smtp', 'generic-webhook'])
    expect(registry.list('storage').map((d) => d.key)).toEqual(['local', 's3', 'cloudflare-r2', 's3-compatible'])
    expect(registry.list('dns').map((d) => d.key)).toEqual(['cloudflare', 'route53', 'ovh', 'manual'])
    expect(registry.list('mailbox').map((d) => d.key)).toEqual(['generic-imap', 'stalwart'])
    for (const def of registry.list()) expect(def.limitations.length).toBeGreaterThan(0)
  })

  it('never claims receiving for generic SMTP', () => {
    const smtp = genericSmtpDefinition.create(genericSmtpDefinition.configSchema.parse({ host: 'smtp.example.net' }), ctx)
    expect(smtp.capabilities.canReceive).toBe(false)
    expect(smtp.receiving).toBeUndefined()
  })

  it('SES never exposes mailbox access', () => {
    const ses = awsSesDefinition.create(awsSesDefinition.configSchema.parse({ region: 'eu-west-3', accessKeyId: 'AKIAEXAMPLEEXAMPLE', secretAccessKey: 'secretsecretsecretsecret' }), ctx)
    expect(ses.capabilities.supportsMailboxAccess).toBe(false)
    expect(ses.capabilities.supportsScopedSmtpCredentials).toBe(false)
  })

  it('validates provider configuration', () => {
    expect(() => awsSesDefinition.configSchema.parse({ region: 'not-a-region', accessKeyId: 'x', secretAccessKey: 'y' })).toThrow()
    expect(() => awsSesDefinition.configSchema.parse({ region: 'eu-west-1', accessKeyId: 'AKIAEXAMPLEEXAMPLE', secretAccessKey: 'secretsecretsecretsecret', receivingEnabled: true })).toThrow(/ingress/)
  })
})

describe('SES notifications', () => {
  const received = {
    Type: 'Notification',
    Message: JSON.stringify({
      notificationType: 'Received',
      receipt: { timestamp: '2026-01-01T00:00:00.000Z', recipients: ['Jobs@example.com'], spamVerdict: { status: 'PASS' }, virusVerdict: { status: 'PASS' }, action: { type: 'S3', bucketName: 'ingress', objectKey: 'relaynest-inbound/abc' } },
      mail: { messageId: 'abc', source: 'sender@example.org' },
    }),
  }
  it('parses received notifications into envelopes with an S3 reference', () => {
    const { envelope } = parseSesQueueMessage(JSON.stringify(received))
    expect(envelope).toMatchObject({ externalId: 'abc', recipients: ['jobs@example.com'], fetchRef: { bucket: 'ingress', key: 'relaynest-inbound/abc' } })
  })
  it('parses bounces per recipient', () => {
    const body = JSON.stringify({ eventType: 'Bounce', mail: { messageId: 'm1' }, bounce: { bounceType: 'Permanent', feedbackId: 'f1', timestamp: '2026-01-01T00:00:00Z', bouncedRecipients: [{ emailAddress: 'a@x.com' }, { emailAddress: 'b@x.com' }] } })
    const { deliveryEvents } = parseSesQueueMessage(body)
    expect(deliveryEvents).toHaveLength(2)
    expect(deliveryEvents[0]).toMatchObject({ type: 'bounced', bounceType: 'permanent', providerMessageId: 'm1', externalEventId: 'f1:a@x.com' })
  })
})

describe('SES SMTP IAM policy', () => {
  it('restricts the action, the identity resource and the From address', () => {
    const policy = buildSmtpPolicy({ region: 'eu-west-3', accountId: '123456789012', identityDomain: 'example.com', allowedFromAddresses: ['jobs@example.com'] })
    const statement = policy.Statement[0]!
    expect(statement.Action).toEqual(['ses:SendRawEmail'])
    expect(statement.Resource).toContain('arn:aws:ses:eu-west-3:123456789012:identity/example.com')
    expect(statement.Resource).not.toContain('*')
    expect(statement.Condition).toEqual({ StringEquals: { 'ses:FromAddress': ['jobs@example.com'] } })
  })
})

describe('local storage', () => {
  it('stores with checksum and rejects path traversal', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'rn-'))
    const storage = new LocalStorage(dir)
    const info = await storage.put('workspaces/w/messages/a.eml', Buffer.from('hello'), { contentType: 'message/rfc822' })
    expect(info.sha256).toBe('2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824')
    expect((await storage.get('workspaces/w/messages/a.eml')).toString()).toBe('hello')
    expect((await storage.head('workspaces/w/messages/a.eml'))?.contentType).toBe('message/rfc822')
    expect((await storage.usage()).objectCount).toBe(1)
    await expect(storage.put('../escape', Buffer.from('x'))).rejects.toThrow(/Invalid object key/)
    await expect(storage.get('/etc/passwd')).rejects.toThrow()
    const health = await storage.healthCheck()
    expect(health.ok).toBe(true)
  })
})

describe('OVH signature', () => {
  it('matches the documented $1$ SHA1 scheme', () => {
    const sig = ovhSignature({ applicationSecret: 'AS', consumerKey: 'CK', method: 'GET', url: 'https://eu.api.ovh.com/1.0/domain/zone', body: '', timestamp: 1700000000 })
    expect(sig).toMatch(/^\$1\$[0-9a-f]{40}$/)
  })
})

describe('webhook receivers', () => {
  it('generic webhook verifies HMAC and parses raw MIME', async () => {
    const provider = genericWebhookDefinition.create({}, ctx)
    const raw = Buffer.from('From: a@x.com\r\nTo: jobs@example.com\r\nSubject: hi\r\n\r\nbody')
    const request = { headers: { 'x-relaynest-signature': signRelaynestPayload('sec', raw), 'x-relaynest-recipients': 'jobs@example.com' }, rawBody: raw, body: null, url: '/' }
    await expect(provider.receiving!.verifyInboundWebhook!(request, 'sec')).resolves.toBeUndefined()
    await expect(provider.receiving!.verifyInboundWebhook!(request, 'nope')).rejects.toThrow()
    const [envelope] = await provider.receiving!.parseInboundWebhook!(request)
    expect(envelope).toMatchObject({ recipients: ['jobs@example.com'] })
    expect(envelope!.rawMime?.equals(raw)).toBe(true)
  })

  it('mailgun rejects unsigned inbound posts', async () => {
    const provider = mailgunDefinition.create(mailgunDefinition.configSchema.parse({ apiKey: 'key-1234567890', webhookSigningKey: 'signing-key-123', receivingEnabled: true }), ctx)
    const timestamp = String(Math.floor(Date.now() / 1000))
    const good = { timestamp, token: 't', signature: createHmac('sha256', 'signing-key-123').update(timestamp + 't').digest('hex') }
    await expect(provider.receiving!.verifyInboundWebhook!({ headers: {}, rawBody: Buffer.alloc(0), body: good, url: '/' }, '')).resolves.toBeUndefined()
    await expect(provider.receiving!.verifyInboundWebhook!({ headers: {}, rawBody: Buffer.alloc(0), body: { ...good, signature: 'x' }, url: '/' }, '')).rejects.toThrow()
  })

  it('postmark requires basic auth and maps bounce events', async () => {
    const provider = postmarkDefinition.create(postmarkDefinition.configSchema.parse({ serverToken: 'server-token-123' }), ctx)
    const body = { RecordType: 'Bounce', MessageID: 'pm-1', ID: 9, Email: 'X@y.com', TypeCode: 1, BouncedAt: '2026-01-01T00:00:00Z', Description: 'Hard bounce' }
    const auth = `Basic ${Buffer.from('relaynest:sek').toString('base64')}`
    const events = await provider.events!.parseDeliveryWebhook({ headers: { authorization: auth }, rawBody: Buffer.alloc(0), body, url: '/' }, 'sek')
    expect(events[0]).toMatchObject({ type: 'bounced', bounceType: 'permanent', recipient: 'x@y.com', providerMessageId: 'pm-1' })
    await expect(provider.events!.parseDeliveryWebhook({ headers: {}, rawBody: Buffer.alloc(0), body, url: '/' }, 'sek')).rejects.toThrow()
  })
})
