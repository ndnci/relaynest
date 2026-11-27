import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { AddressInfo } from 'node:net'
import nodemailer from 'nodemailer'

process.env.SMTP_ALLOW_INSECURE_AUTH = 'false'
process.env.INTERNAL_API_TOKEN = 'test'

const { createSmtpServer } = await import('../src/server.js')
const { SubmissionRejectedError } = await import('../src/api-client.js')

const submitted: Array<{ envelopeFrom: string; envelopeRecipients: string[] }> = []
const deps = {
  authenticate: async (username: string, password: string) =>
    username === 'jobs@example.com' && password === 'correct-password'
      ? { credentialId: 'cred-1', workspaceId: 'w1', allowedSenders: ['jobs@example.com'], rateLimitPerHour: 1000, maxMessageBytes: 1_000_000 }
      : null,
  submit: async (input: { envelopeFrom: string; envelopeRecipients: string[]; raw: Buffer }) => {
    if (input.raw.toString().includes('From: support@example.com')) throw new SubmissionRejectedError('Header From not allowed', 'sender_not_allowed')
    submitted.push(input)
    return { messageId: 'msg-1' }
  },
}

const server = createSmtpServer(false, deps)
let port = 0

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  port = (server.server.address() as AddressInfo).port
})
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())))

const transport = (user?: string, pass?: string) =>
  nodemailer.createTransport({ host: '127.0.0.1', port, secure: false, requireTLS: true, tls: { rejectUnauthorized: false }, auth: user ? { user, pass: pass! } : undefined })

describe('Relaynest SMTP gateway', () => {
  it('accepts authenticated submissions from an allowed sender over STARTTLS', async () => {
    const info = await transport('jobs@example.com', 'correct-password').sendMail({ from: 'jobs@example.com', to: 'alice@example.org', subject: 'Hi', text: 'Hello' })
    expect(info.response).toMatch(/Queued as msg-1/)
    expect(submitted.at(-1)).toMatchObject({ envelopeFrom: 'jobs@example.com', envelopeRecipients: ['alice@example.org'] })
  })

  it('rejects invalid credentials', async () => {
    await expect(transport('jobs@example.com', 'wrong').sendMail({ from: 'jobs@example.com', to: 'a@b.com', subject: 'x', text: 'x' })).rejects.toThrow(/535|Authentication failed/)
  })

  it('is not an open relay: unauthenticated mail is refused', async () => {
    await expect(transport().sendMail({ from: 'anyone@example.net', to: 'victim@example.org', subject: 'x', text: 'x' })).rejects.toThrow(/530|Authentication/)
  })

  it('refuses envelope senders outside the credential allow-list', async () => {
    await expect(transport('jobs@example.com', 'correct-password').sendMail({ from: 'support@example.com', to: 'a@b.com', subject: 'x', text: 'x' })).rejects.toThrow(/553|not allowed/)
  })

  it('refuses spoofed header From even with an allowed envelope sender', async () => {
    await expect(
      transport('jobs@example.com', 'correct-password').sendMail({ envelope: { from: 'jobs@example.com', to: ['a@b.com'] }, from: 'support@example.com', to: 'a@b.com', subject: 'x', text: 'x' })
    ).rejects.toThrow(/550|not allowed/)
  })
})
