import { z } from 'zod'
import { verifyMailgunSignature } from '@relaynest/core'
import {
  WebhookVerificationError,
  type DeliveryEventType,
  type DomainRegistration,
  type EmailProvider,
  type ProviderDefinition,
  type RequiredDnsRecord,
  type WebhookRequest,
} from '@relaynest/provider-contracts'
import { RestClient, capabilities, timed } from '../../util.js'

const schema = z.object({
  apiKey: z.string().min(10),
  region: z.enum(['us', 'eu']).default('us'),
  webhookSigningKey: z.string().min(10),
  receivingEnabled: z.boolean().default(false),
})
type MailgunConfig = z.infer<typeof schema>

interface MailgunDomainResponse {
  domain: { name: string; state: string }
  sending_dns_records?: Array<{ record_type: string; name: string; value: string; valid: string }>
  receiving_dns_records?: Array<{ record_type: string; value: string; priority?: string; valid: string }>
}

function toRegistration(res: MailgunDomainResponse): DomainRegistration {
  const name = res.domain.name
  const records: RequiredDnsRecord[] = []
  for (const r of res.sending_dns_records ?? []) {
    const type = r.record_type.toUpperCase() as RequiredDnsRecord['type']
    let purpose: RequiredDnsRecord['purpose'] = 'other'
    if (type === 'TXT' && /v=spf1/i.test(r.value)) purpose = 'spf'
    else if (type === 'TXT' && /_domainkey/.test(r.name)) purpose = 'dkim'
    else if (type === 'CNAME') purpose = 'tracking'
    records.push({ type, name: r.name, value: r.value, purpose, spfMechanism: purpose === 'spf' ? 'include:mailgun.org' : undefined })
  }
  for (const r of res.receiving_dns_records ?? []) {
    records.push({ type: 'MX', name, value: r.value, priority: r.priority ? Number(r.priority) : 10, purpose: 'mx' })
  }
  return { providerDomainId: name, status: res.domain.state === 'active' ? 'verified' : 'pending', records, details: { state: res.domain.state } }
}

function senderDomain(from: string): string {
  const match = /@([^>\s]+)>?\s*$/.exec(from)
  if (!match) throw new Error(`Cannot determine sending domain from ${from}`)
  return match[1]!.toLowerCase()
}

const EVENTS: Record<string, DeliveryEventType> = {
  accepted: 'sent',
  delivered: 'delivered',
  failed: 'failed',
  rejected: 'rejected',
  complained: 'complained',
  opened: 'opened',
  clicked: 'clicked',
}

function verifyForm(request: WebhookRequest, key: string) {
  const body = request.body as Record<string, string>
  try {
    verifyMailgunSignature({ signingKey: key, timestamp: body.timestamp, token: body.token, signature: body.signature })
  } catch (error) {
    throw new WebhookVerificationError((error as Error).message)
  }
}

export const mailgunDefinition: ProviderDefinition<MailgunConfig, EmailProvider> = {
  key: 'mailgun',
  kind: 'email',
  displayName: 'Mailgun',
  maturity: 'stable',
  docsUrl: 'https://documentation.mailgun.com/docs/mailgun/api-reference/',
  description: 'Raw MIME sending, domain verification, inbound routes forwarding raw MIME, and signed event webhooks (US and EU regions).',
  limitations: [
    'Mailgun SMTP credentials are per domain, not per sender: Relaynest uses its SMTP gateway for per-identity restrictions.',
    'Inbound routes forward to a public URL; Relaynest must be reachable from the internet.',
  ],
  configFields: [
    { key: 'apiKey', type: 'secret', required: true },
    { key: 'region', type: 'select', required: true, default: 'us', options: [ { value: 'us', label: 'US (api.mailgun.net)' }, { value: 'eu', label: 'EU (api.eu.mailgun.net)' } ] },
    { key: 'webhookSigningKey', type: 'secret', required: true },
    { key: 'receivingEnabled', type: 'boolean', required: false, default: false },
  ],
  configSchema: schema as never,
  secretFields: ['apiKey', 'webhookSigningKey'],
  create(config, ctx) {
    const base = config.region === 'eu' ? 'https://api.eu.mailgun.net' : 'https://api.mailgun.net'
    const api = new RestClient('mailgun', base, ctx, { Authorization: `Basic ${Buffer.from(`api:${config.apiKey}`).toString('base64')}` })
    return {
      key: 'mailgun',
      capabilities: capabilities({
        canSend: true,
        canReceive: config.receivingEnabled,
        supportsRawMimeSend: true,
        supportsScheduledSend: true,
        supportsInboundWebhooks: config.receivingEnabled,
        supportsInboundRawMime: config.receivingEnabled,
        supportsDomainVerification: true,
        supportsDeliveryEvents: true,
        supportsBounceEvents: true,
      }),
      healthCheck: () => timed(async () => {
        const res = await api.request<{ total_count: number }>('/v4/domains', { query: { limit: 1 } })
        return `${res.total_count} domain(s) in account`
      }),
      sending: {
        async send(message) {
          const form = new FormData()
          for (const rcpt of message.envelopeRecipients) form.append('to', rcpt)
          form.append('message', new Blob([new Uint8Array(message.rawMime)], { type: 'message/rfc822' }), 'message.eml')
          if (message.scheduledAt) form.append('o:deliverytime', message.scheduledAt.toUTCString())
          form.append('v:relaynest_message_id', message.relaynestMessageId)
          const res = await api.request<{ id: string }>(`/v3/${senderDomain(message.from)}/messages.mime`, { method: 'POST', form })
          return { providerMessageId: res.id.replace(/^<|>$/g, ''), scheduled: Boolean(message.scheduledAt) }
        },
      },
      domains: {
        async registerDomain(domain) {
          const form = new URLSearchParams({ name: domain })
          await api.request('/v4/domains', { method: 'POST', form, okStatuses: [400] })
          return toRegistration(await api.request<MailgunDomainResponse>(`/v4/domains/${domain}`))
        },
        async getDomain(domain) {
          return toRegistration(await api.request<MailgunDomainResponse>(`/v4/domains/${domain}`))
        },
        async verifyDomain(domain) {
          return toRegistration(await api.request<MailgunDomainResponse>(`/v4/domains/${domain}/verify`, { method: 'PUT' }))
        },
        async removeDomain(domain) {
          await api.request(`/v3/domains/${domain}`, { method: 'DELETE' })
        },
      },
      receiving: config.receivingEnabled
        ? {
            mode: 'webhook',
            requiredInboundDnsRecords: (domain) => [
              { type: 'MX', name: domain, value: config.region === 'eu' ? 'mxa.eu.mailgun.org' : 'mxa.mailgun.org', priority: 10, purpose: 'mx' },
              { type: 'MX', name: domain, value: config.region === 'eu' ? 'mxb.eu.mailgun.org' : 'mxb.mailgun.org', priority: 10, purpose: 'mx' },
            ],
            async verifyInboundWebhook(request) {
              verifyForm(request, config.webhookSigningKey)
            },
            async parseInboundWebhook(request) {
              const body = request.body as Record<string, string>
              const raw = request.files?.['body-mime'] ?? (body['body-mime'] ? Buffer.from(body['body-mime']) : undefined)
              if (!raw) throw new WebhookVerificationError('Mailgun route must forward to a URL ending in /mime to receive raw MIME')
              return [{
                externalId: `${body.token}:${body.timestamp}`,
                recipients: String(body.recipient ?? '').split(',').map((r) => r.trim().toLowerCase()).filter(Boolean),
                sender: body.sender,
                rawMime: raw,
                receivedAt: new Date(Number(body.timestamp) * 1000),
              }]
            },
            async configureInboundRoute(setup) {
              const form = new URLSearchParams()
              form.append('priority', '10')
              form.append('description', `Relaynest inbound for ${setup.domain}`)
              form.append('expression', `match_recipient(".*@${setup.domain.replace(/\./g, '\\.')}")`)
              form.append('action', `forward("${setup.webhookUrl}/mime")`)
              form.append('action', 'stop()')
              const res = await api.request<{ route: { id: string } }>('/v3/routes', { method: 'POST', form })
              return { externalRef: res.route.id, notes: ['Mailgun route created; it forwards raw MIME to Relaynest.'] }
            },
          }
        : undefined,
      events: {
        async parseDeliveryWebhook(request) {
          const body = request.body as { signature: { timestamp: string; token: string; signature: string }; 'event-data': { id: string; event: string; timestamp: number; recipient?: string; severity?: string; reason?: string; message?: { headers?: Record<string, string> }; 'delivery-status'?: { description?: string; message?: string } } }
          try {
            verifyMailgunSignature({ signingKey: config.webhookSigningKey, ...body.signature })
          } catch (error) {
            throw new WebhookVerificationError((error as Error).message)
          }
          const data = body['event-data']
          let type = EVENTS[data.event]
          if (!type) return []
          if (data.event === 'failed') type = data.severity === 'temporary' ? 'deferred' : 'bounced'
          const messageId = (data.message?.headers?.['message-id'] ?? '').replace(/^<|>$/g, '')
          return [{
            externalEventId: data.id,
            providerMessageId: messageId,
            type,
            recipient: data.recipient?.toLowerCase(),
            occurredAt: new Date(data.timestamp * 1000),
            bounceType: data.event === 'failed' ? (data.severity === 'permanent' ? 'permanent' : 'transient') : undefined,
            description: data['delivery-status']?.description || data['delivery-status']?.message || data.reason,
            raw: data,
          }]
        },
      },
    }
  },
}
