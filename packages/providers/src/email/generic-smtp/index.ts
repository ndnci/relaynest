import { z } from 'zod'
import nodemailer from 'nodemailer'
import { ProviderError, type EmailProvider, type ProviderDefinition } from '@relaynest/provider-contracts'
import { capabilities, timed } from '../../util.js'

const schema = z.object({
  host: z.string().min(1),
  port: z.coerce.number().int().min(1).max(65535).default(587),
  security: z.enum(['starttls', 'tls', 'none']).default('starttls'),
  username: z.string().optional(),
  password: z.string().optional(),
  rejectUnauthorized: z.boolean().default(true),
  connectionTimeoutMs: z.coerce.number().int().min(1000).max(120000).default(15000),
  allowedSenderDomains: z.string().optional(),
})
type SmtpConfig = z.infer<typeof schema>

function senderAllowed(from: string, allowed: string | undefined): boolean {
  if (!allowed?.trim()) return true
  const domain = (/@([^>\s]+)>?\s*$/.exec(from)?.[1] ?? '').toLowerCase()
  return allowed.split(',').map((d) => d.trim().toLowerCase()).filter(Boolean).includes(domain)
}

export const genericSmtpDefinition: ProviderDefinition<SmtpConfig, EmailProvider> = {
  key: 'generic-smtp',
  kind: 'email',
  displayName: 'Generic SMTP',
  maturity: 'stable',
  docsUrl: 'https://github.com/relaynest/relaynest/blob/main/docs/smtp.md',
  description: 'Send through any standard SMTP server (STARTTLS, implicit TLS or plain) with optional sender domain restrictions.',
  limitations: [
    'Sending only: SMTP is not a receiving mechanism. Configure an inbound provider or the generic webhook to receive mail.',
    'Delivery, bounce and complaint events are not reported; messages stay in the "sent" state once the server accepts them.',
    'Domain verification depends on your SMTP server and is not managed by Relaynest.',
  ],
  configFields: [
    { key: 'host', type: 'string', required: true, placeholder: 'smtp.example.net' },
    { key: 'port', type: 'number', required: true, default: 587 },
    { key: 'security', type: 'select', required: true, default: 'starttls', options: [ { value: 'starttls', label: 'STARTTLS (required)' }, { value: 'tls', label: 'Implicit TLS' }, { value: 'none', label: 'None (insecure)' } ] },
    { key: 'username', type: 'string', required: false },
    { key: 'password', type: 'secret', required: false },
    { key: 'rejectUnauthorized', type: 'boolean', required: false, default: true },
    { key: 'connectionTimeoutMs', type: 'number', required: false, default: 15000 },
    { key: 'allowedSenderDomains', type: 'string', required: false, placeholder: 'example.com, example.org' },
  ],
  configSchema: schema as never,
  secretFields: ['password'],
  create(config, ctx) {
    const transporter = () =>
      nodemailer.createTransport({
        host: config.host,
        port: config.port,
        secure: config.security === 'tls',
        requireTLS: config.security === 'starttls',
        ignoreTLS: config.security === 'none',
        auth: config.username ? { user: config.username, pass: config.password ?? '' } : undefined,
        connectionTimeout: config.connectionTimeoutMs,
        greetingTimeout: config.connectionTimeoutMs,
        socketTimeout: config.connectionTimeoutMs * 4,
        tls: { rejectUnauthorized: config.rejectUnauthorized },
      })
    return {
      key: 'generic-smtp',
      capabilities: capabilities({ canSend: true, supportsRawMimeSend: true, supportsNativeSmtp: true }),
      healthCheck: () => timed(async () => {
        await ctx.assertHostAllowed(config.host)
        const t = transporter()
        try {
          await t.verify()
        } finally {
          t.close()
        }
        return `Connected to ${config.host}:${config.port}`
      }),
      sending: {
        async send(message) {
          if (!senderAllowed(message.from, config.allowedSenderDomains)) {
            throw new ProviderError('generic-smtp', 'rejected', 'The sender domain is not allowed by this SMTP connection')
          }
          await ctx.assertHostAllowed(config.host)
          const t = transporter()
          try {
            const from = /<([^>]+)>/.exec(message.from)?.[1] ?? message.from
            const info = await t.sendMail({ envelope: { from, to: message.envelopeRecipients }, raw: message.rawMime })
            if (info.rejected.length > 0 && info.accepted.length === 0) {
              throw new ProviderError('generic-smtp', 'rejected', `All recipients were rejected: ${info.response}`)
            }
            return { providerMessageId: (info.messageId ?? message.messageId).replace(/^<|>$/g, '') }
          } catch (error) {
            if (error instanceof ProviderError) throw error
            const e = error as { responseCode?: number; message: string; code?: string }
            const permanent = (e.responseCode ?? 0) >= 500
            throw new ProviderError('generic-smtp', permanent ? 'rejected' : e.code === 'EAUTH' ? 'auth_failed' : 'network', e.message, { retryable: !permanent && e.code !== 'EAUTH', cause: error })
          } finally {
            t.close()
          }
        },
      },
    }
  },
}
