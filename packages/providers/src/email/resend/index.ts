import { z } from 'zod'
import { verifySvixSignature } from '@relaynest/core'
import {
  WebhookVerificationError,
  type DeliveryEvent,
  type DeliveryEventType,
  type DomainRegistration,
  type EmailProvider,
  type InboundEnvelope,
  type ProviderDefinition,
  type RequiredDnsRecord,
  type WebhookRequest,
} from '@relaynest/provider-contracts'
import { RestClient, capabilities, header, timed } from '../../util.js'

const schema = z.object({
  apiKey: z.string().startsWith('re_'),
  region: z.enum(['us-east-1', 'eu-west-1', 'sa-east-1', 'ap-northeast-1']).default('us-east-1'),
  receivingEnabled: z.boolean().default(false),
})
type ResendConfig = z.infer<typeof schema>

interface ResendDomain {
  id: string
  name: string
  status: string
  region: string
  records?: Array<{ record: string; name: string; type: string; value: string; priority?: number; status?: string }>
}

function fqdn(name: string, domain: string): string {
  if (!name || name === '@') return domain
  return name.endsWith(domain) ? name : `${name}.${domain}`
}

function mapRecords(domain: ResendDomain): RequiredDnsRecord[] {
  return (domain.records ?? []).map((r) => {
    const type = r.type.toUpperCase() as RequiredDnsRecord['type']
    let purpose: RequiredDnsRecord['purpose'] = 'other'
    if (r.record === 'DKIM') purpose = 'dkim'
    else if (r.record === 'SPF') purpose = type === 'MX' ? 'mail_from_mx' : 'mail_from_spf'
    else if (r.record === 'Receiving') purpose = 'mx'
    else if (r.record === 'Tracking') purpose = 'tracking'
    return {
      type,
      name: fqdn(r.name, domain.name),
      value: r.value,
      priority: r.priority,
      purpose,
      spfMechanism: purpose === 'mail_from_spf' ? /include:\S+/.exec(r.value)?.[0] : undefined,
    }
  })
}

function toRegistration(domain: ResendDomain): DomainRegistration {
  return {
    providerDomainId: domain.id,
    status: domain.status === 'verified' ? 'verified' : domain.status === 'failed' ? 'failed' : 'pending',
    records: mapRecords(domain),
    details: { status: domain.status, region: domain.region },
  }
}

const EVENTS: Record<string, DeliveryEventType> = {
  'email.sent': 'sent',
  'email.delivered': 'delivered',
  'email.delivery_delayed': 'deferred',
  'email.bounced': 'bounced',
  'email.complained': 'complained',
  'email.failed': 'failed',
  'email.suppressed': 'rejected',
  'email.opened': 'opened',
  'email.clicked': 'clicked',
}

function verify(request: WebhookRequest, secret: string) {
  try {
    verifySvixSignature({
      secret,
      id: header(request, 'svix-id'),
      timestamp: header(request, 'svix-timestamp'),
      signature: header(request, 'svix-signature'),
      rawBody: request.rawBody,
    })
  } catch (error) {
    throw new WebhookVerificationError((error as Error).message)
  }
}

export const resendDefinition: ProviderDefinition<ResendConfig, EmailProvider> = {
  key: 'resend',
  kind: 'email',
  displayName: 'Resend',
  maturity: 'stable',
  docsUrl: 'https://resend.com/docs',
  description: 'Sending API with scheduling, domain verification, Svix-signed webhooks and inbound receiving (raw MIME download).',
  limitations: [
    'No scoped SMTP credentials per sender: use the Relaynest SMTP gateway for per-identity SMTP access.',
    'Inbound webhooks only carry metadata; Relaynest downloads the raw message through the API.',
    'Webhooks must be created in the Resend dashboard; paste the signing secret into the Relaynest endpoint.',
    'Resend only receives when its MX record has the lowest priority value for the domain.',
  ],
  configFields: [
    { key: 'apiKey', type: 'secret', required: true, placeholder: 're_...' },
    { key: 'region', type: 'select', required: true, default: 'us-east-1', options: ['us-east-1', 'eu-west-1', 'sa-east-1', 'ap-northeast-1'].map((v) => ({ value: v, label: v })) },
    { key: 'receivingEnabled', type: 'boolean', required: false, default: false },
  ],
  configSchema: schema as never,
  secretFields: ['apiKey'],
  create(config, ctx) {
    const api = new RestClient('resend', 'https://api.resend.com', ctx, { Authorization: `Bearer ${config.apiKey}` })
    return {
      key: 'resend',
      capabilities: capabilities({
        canSend: true,
        canReceive: config.receivingEnabled,
        supportsScheduledSend: true,
        supportsInboundWebhooks: config.receivingEnabled,
        supportsInboundRawMime: config.receivingEnabled,
        supportsDomainVerification: true,
        supportsDeliveryEvents: true,
        supportsBounceEvents: true,
      }),
      healthCheck: () =>
        timed(async () => {
          const list = await api.request<{ data: unknown[] }>('/domains', { query: { limit: 1 } })
          return `API reachable (${list.data.length ? 'domains found' : 'no domains yet'})`
        }),
      sending: {
        async send(message) {
          const headers: Record<string, string> = { ...message.headers }
          const result = await api.request<{ id: string }>('/emails', {
            method: 'POST',
            headers: { 'Idempotency-Key': message.relaynestMessageId },
            body: {
              from: message.from,
              to: message.to,
              cc: message.cc.length ? message.cc : undefined,
              bcc: message.bcc.length ? message.bcc : undefined,
              reply_to: message.replyTo.length ? message.replyTo : undefined,
              subject: message.subject,
              html: message.html,
              text: message.text ?? '',
              headers,
              scheduled_at: message.scheduledAt?.toISOString(),
              attachments: message.attachments.map((a) => ({
                filename: a.filename,
                content: a.content.toString('base64'),
                content_type: a.contentType,
                content_id: a.contentId,
              })),
              tags: [{ name: 'relaynest_message_id', value: message.relaynestMessageId.replace(/[^A-Za-z0-9_-]/g, '_') }],
            },
          })
          return { providerMessageId: result.id, scheduled: Boolean(message.scheduledAt) }
        },
      },
      domains: {
        async registerDomain(domain, options) {
          const created = await api.request<ResendDomain>('/domains', {
            method: 'POST',
            body: {
              name: domain,
              region: config.region,
              capabilities: { sending: 'enabled', receiving: options.enableReceiving || config.receivingEnabled ? 'enabled' : 'disabled' },
            },
          })
          return toRegistration({ ...created, name: domain })
        },
        async getDomain(_domain, id) {
          return toRegistration(await api.request<ResendDomain>(`/domains/${id}`))
        },
        async verifyDomain(_domain, id) {
          await api.request(`/domains/${id}/verify`, { method: 'POST' })
          return toRegistration(await api.request<ResendDomain>(`/domains/${id}`))
        },
        async removeDomain(_domain, id) {
          await api.request(`/domains/${id}`, { method: 'DELETE' })
        },
      },
      receiving: config.receivingEnabled
        ? {
            mode: 'webhook',
            requiredInboundDnsRecords: () => [],
            async verifyInboundWebhook(request, secret) {
              verify(request, secret)
            },
            async parseInboundWebhook(request) {
              const payload = request.body as { type: string; created_at: string; data: { email_id: string; from: string; to: string[]; received_for?: string[] } }
              if (payload.type !== 'email.received') return []
              const envelope: InboundEnvelope = {
                externalId: payload.data.email_id,
                recipients: (payload.data.received_for?.length ? payload.data.received_for : payload.data.to).map((r) => r.toLowerCase()),
                sender: payload.data.from,
                receivedAt: new Date(payload.created_at),
                fetchRef: { emailId: payload.data.email_id },
              }
              return [envelope]
            },
            async fetchRawMessage(envelope) {
              const id = (envelope.fetchRef as { emailId: string }).emailId
              const email = await api.request<{ raw: { download_url: string } | null }>(`/emails/receiving/${id}`)
              if (!email.raw?.download_url) throw new Error('Resend did not provide a raw download URL for this message')
              const response = await ctx.fetch(email.raw.download_url)
              if (!response.ok) throw new Error(`Raw download failed with ${response.status}`)
              return Buffer.from(await response.arrayBuffer())
            },
            inboundSetupInstructions: (setup) => [
              `Enable receiving for ${setup.domain} in Resend and publish the MX record shown in the Resend dashboard (it must have the lowest priority value).`,
              `Create a webhook in Resend for the "email.received" event pointing to ${setup.webhookUrl}.`,
              'Copy the webhook signing secret (whsec_...) into this Relaynest endpoint.',
            ],
          }
        : undefined,
      events: {
        async parseDeliveryWebhook(request, secret) {
          if (!secret) throw new WebhookVerificationError('A signing secret is required for Resend webhooks')
          verify(request, secret)
          const payload = request.body as { type: string; created_at: string; data: { email_id: string; to?: string[]; bounce?: { type?: string; message?: string } } }
          const type = EVENTS[payload.type]
          if (!type) return []
          const svixId = header(request, 'svix-id') ?? `${payload.data.email_id}:${payload.type}`
          const events: DeliveryEvent[] = (payload.data.to?.length ? payload.data.to : [undefined]).map((to) => ({
            externalEventId: `${svixId}:${to ?? ''}`,
            providerMessageId: payload.data.email_id,
            type,
            recipient: to?.toLowerCase(),
            occurredAt: new Date(payload.created_at),
            bounceType: payload.data.bounce ? (payload.data.bounce.type === 'Permanent' ? 'permanent' : payload.data.bounce.type === 'Transient' ? 'transient' : 'undetermined') : undefined,
            description: payload.data.bounce?.message,
            raw: payload,
          }))
          return events
        },
      },
    }
  },
}
