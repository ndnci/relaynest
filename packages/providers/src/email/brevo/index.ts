import { z } from 'zod'
import { buildMime, verifyBearerToken } from '@relaynest/core'
import {
  WebhookVerificationError,
  type DeliveryEventType,
  type DomainRegistration,
  type EmailProvider,
  type ProviderDefinition,
  type RequiredDnsRecord,
  type WebhookRequest,
} from '@relaynest/provider-contracts'
import { RestClient, capabilities, header, parseNameAddress, timed } from '../../util.js'

const schema = z.object({ apiKey: z.string().min(10), receivingEnabled: z.boolean().default(false) })
type BrevoConfig = z.infer<typeof schema>

interface BrevoDnsRecord { host_name: string; type: string; value: string; status: boolean }
interface BrevoDomain { domain?: string; domain_name?: string; verified?: boolean; authenticated?: boolean; dns_records: Record<string, BrevoDnsRecord> }

function toRegistration(domain: string, d: BrevoDomain): DomainRegistration {
  const records: RequiredDnsRecord[] = Object.entries(d.dns_records ?? {}).map(([kind, r]) => ({
    type: r.type.toUpperCase() as RequiredDnsRecord['type'],
    name: !r.host_name || r.host_name === '@' ? domain : r.host_name.endsWith(domain) ? r.host_name : `${r.host_name}.${domain}`,
    value: r.value,
    purpose: kind === 'dkim_record' ? 'dkim' : kind === 'dmarc_record' ? 'dmarc' : kind === 'brevo_code' ? 'verification' : 'other',
  }))
  return { providerDomainId: domain, status: d.authenticated ? 'verified' : 'pending', records, details: { verified: d.verified, authenticated: d.authenticated } }
}

const EVENTS: Record<string, DeliveryEventType> = {
  request: 'sent',
  delivered: 'delivered',
  deferred: 'deferred',
  soft_bounce: 'deferred',
  hard_bounce: 'bounced',
  spam: 'complained',
  blocked: 'rejected',
  invalid_email: 'rejected',
  error: 'failed',
  opened: 'opened',
  click: 'clicked',
}

interface BrevoInboundItem {
  Uuid: string[]
  MessageId: string
  InReplyTo?: string | null
  From: { Name?: string; Address: string }
  To: Array<{ Name?: string; Address: string }>
  Cc?: Array<{ Name?: string; Address: string }>
  Recipients: string[]
  ReplyTo?: { Address: string } | null
  SentAtDate: string
  Subject: string
  RawHtmlBody?: string | null
  RawTextBody?: string | null
  Attachments?: Array<{ Name: string; ContentType: string; ContentID?: string; DownloadToken: string }>
}

function verify(request: WebhookRequest, secret: string) {
  try {
    verifyBearerToken(header(request, 'authorization'), secret)
  } catch (error) {
    throw new WebhookVerificationError((error as Error).message)
  }
}

export const brevoDefinition: ProviderDefinition<BrevoConfig, EmailProvider> = {
  key: 'brevo',
  kind: 'email',
  displayName: 'Brevo',
  maturity: 'stable',
  docsUrl: 'https://developers.brevo.com',
  description: 'Transactional sending with scheduling, sender domain authentication, inbound parsing webhooks and transactional event webhooks.',
  limitations: [
    'Brevo inbound parsing does not provide the original raw MIME. Relaynest rebuilds a MIME message from the parsed fields and downloads attachments through the API.',
    'Inbound parsing should use a dedicated receiving subdomain (MX to inbound1/inbound2.sendinblue.com).',
    'Webhooks are not signed; Relaynest configures a bearer token on each webhook.',
    'Brevo SMTP keys are account-wide: use the Relaynest SMTP gateway for per-identity credentials.',
  ],
  configFields: [
    { key: 'apiKey', type: 'secret', required: true },
    { key: 'receivingEnabled', type: 'boolean', required: false, default: false },
  ],
  configSchema: schema as never,
  secretFields: ['apiKey'],
  create(config, ctx) {
    const api = new RestClient('brevo', 'https://api.brevo.com', ctx, { 'api-key': config.apiKey })
    return {
      key: 'brevo',
      capabilities: capabilities({
        canSend: true,
        canReceive: config.receivingEnabled,
        supportsScheduledSend: true,
        supportsInboundWebhooks: config.receivingEnabled,
        supportsDomainVerification: true,
        supportsDeliveryEvents: true,
        supportsBounceEvents: true,
      }),
      healthCheck: () => timed(async () => {
        const a = await api.request<{ email: string }>('/v3/account')
        return `Account ${a.email} reachable`
      }),
      sending: {
        async send(message) {
          const person = (v: string) => { const p = parseNameAddress(v); return { email: p.email, name: p.name } }
          const html = message.html ?? (message.text ? `<pre style="font-family:inherit;white-space:pre-wrap">${message.text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)}</pre>` : undefined)
          const res = await api.request<{ messageId?: string; messageIds?: string[] }>('/v3/smtp/email', {
            method: 'POST',
            body: {
              sender: person(message.from),
              to: message.to.map(person),
              cc: message.cc.length ? message.cc.map(person) : undefined,
              bcc: message.bcc.length ? message.bcc.map(person) : undefined,
              replyTo: message.replyTo[0] ? person(message.replyTo[0]) : undefined,
              subject: message.subject,
              htmlContent: html,
              textContent: message.text,
              headers: { ...message.headers, 'X-Relaynest-Message-Id': message.relaynestMessageId },
              scheduledAt: message.scheduledAt?.toISOString(),
              attachment: message.attachments.length ? message.attachments.map((a) => ({ name: a.filename, content: a.content.toString('base64') })) : undefined,
            },
          })
          const id = res.messageId ?? res.messageIds?.[0]
          if (!id) throw new Error('Brevo did not return a messageId')
          return { providerMessageId: id.replace(/^<|>$/g, ''), scheduled: Boolean(message.scheduledAt) }
        },
      },
      domains: {
        async registerDomain(domain) {
          await api.request('/v3/senders/domains', { method: 'POST', body: { name: domain }, okStatuses: [400] })
          return toRegistration(domain, await api.request<BrevoDomain>(`/v3/senders/domains/${domain}`))
        },
        async getDomain(domain) {
          return toRegistration(domain, await api.request<BrevoDomain>(`/v3/senders/domains/${domain}`))
        },
        async verifyDomain(domain) {
          await api.request(`/v3/senders/domains/${domain}/authenticate`, { method: 'PUT', okStatuses: [400] })
          return toRegistration(domain, await api.request<BrevoDomain>(`/v3/senders/domains/${domain}`))
        },
        async removeDomain(domain) {
          await api.request(`/v3/senders/domains/${domain}`, { method: 'DELETE' })
        },
      },
      receiving: config.receivingEnabled
        ? {
            mode: 'webhook',
            requiredInboundDnsRecords: (domain) => [
              { type: 'MX', name: domain, value: 'inbound1.sendinblue.com', priority: 10, purpose: 'mx' },
              { type: 'MX', name: domain, value: 'inbound2.sendinblue.com', priority: 20, purpose: 'mx' },
            ],
            async verifyInboundWebhook(request, secret) {
              verify(request, secret)
            },
            async parseInboundWebhook(request) {
              const body = request.body as { items: BrevoInboundItem[] }
              return (body.items ?? []).map((item) => ({
                externalId: item.Uuid?.[0] ?? item.MessageId,
                recipients: item.Recipients.map((r) => r.toLowerCase()),
                sender: item.From.Address,
                receivedAt: new Date(item.SentAtDate),
                fetchRef: { item },
              }))
            },
            async fetchRawMessage(envelope) {
              const item = (envelope.fetchRef as { item: BrevoInboundItem }).item
              const attachments = []
              for (const a of item.Attachments ?? []) {
                const res = await api.raw(`/v3/inbound/attachments/${encodeURIComponent(a.DownloadToken)}`, { headers: { Accept: '*/*' } })
                attachments.push({ filename: a.Name, contentType: a.ContentType, content: Buffer.from(await res.arrayBuffer()), contentId: a.ContentID || undefined })
              }
              const fmt = (p: { Name?: string; Address: string }) => (p.Name ? `"${p.Name.replace(/"/g, '')}" <${p.Address}>` : p.Address)
              return buildMime({
                from: fmt(item.From),
                to: item.To.map(fmt),
                cc: (item.Cc ?? []).map(fmt),
                replyTo: item.ReplyTo ? [item.ReplyTo.Address] : undefined,
                subject: item.Subject,
                text: item.RawTextBody ?? undefined,
                html: item.RawHtmlBody ?? undefined,
                messageId: item.MessageId,
                inReplyTo: item.InReplyTo ?? undefined,
                date: new Date(item.SentAtDate),
                headers: { 'X-Relaynest-Reconstructed': 'brevo-inbound-parse' },
                attachments,
              })
            },
            async configureInboundRoute(setup) {
              const res = await api.request<{ id: number }>('/v3/webhooks', {
                method: 'POST',
                body: { type: 'inbound', events: ['inboundEmailProcessed'], url: setup.webhookUrl, domain: setup.domain, description: 'Relaynest inbound', auth: { type: 'bearer', token: setup.webhookSecret } },
              })
              return { externalRef: String(res.id), notes: ['Brevo inbound webhook created with bearer authentication.'] }
            },
          }
        : undefined,
      events: {
        async parseDeliveryWebhook(request, secret) {
          if (!secret) throw new WebhookVerificationError('Brevo webhooks require a bearer token')
          verify(request, secret)
          const p = request.body as { event: string; email?: string; 'message-id'?: string; ts_event?: number; ts_epoch?: number; reason?: string }
          const type = EVENTS[p.event]
          if (!type || !p['message-id']) return []
          return [{
            externalEventId: `${p['message-id']}:${p.event}:${p.email ?? ''}:${p.ts_epoch ?? p.ts_event ?? ''}`,
            providerMessageId: p['message-id'].replace(/^<|>$/g, ''),
            type,
            recipient: p.email?.toLowerCase(),
            occurredAt: p.ts_epoch ? new Date(p.ts_epoch) : p.ts_event ? new Date(p.ts_event * 1000) : new Date(),
            bounceType: p.event === 'hard_bounce' ? 'permanent' : p.event === 'soft_bounce' ? 'transient' : undefined,
            description: p.reason,
            raw: p,
          }]
        },
      },
    }
  },
}
