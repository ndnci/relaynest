import { z } from 'zod'
import { buildMime, verifyBasicAuth } from '@relaynest/core'
import {
  UnsupportedFeatureError,
  WebhookVerificationError,
  type DeliveryEventType,
  type DomainRegistration,
  type EmailProvider,
  type ProviderDefinition,
  type RequiredDnsRecord,
  type WebhookRequest,
} from '@relaynest/provider-contracts'
import { RestClient, capabilities, header, joinAddresses, timed } from '../../util.js'

const schema = z.object({
  serverToken: z.string().min(10),
  accountToken: z.string().optional(),
  messageStream: z.string().default('outbound'),
  receivingEnabled: z.boolean().default(false),
})
type PostmarkConfig = z.infer<typeof schema>

interface PostmarkDomain {
  ID: number
  Name: string
  DKIMVerified: boolean
  DKIMHost?: string
  DKIMTextValue?: string
  DKIMPendingHost?: string
  DKIMPendingTextValue?: string
  ReturnPathDomain?: string
  ReturnPathDomainVerified: boolean
  ReturnPathDomainCNAMEValue?: string
}

function toRegistration(d: PostmarkDomain): DomainRegistration {
  const records: RequiredDnsRecord[] = []
  const host = d.DKIMPendingHost || d.DKIMHost
  const value = d.DKIMPendingTextValue || d.DKIMTextValue
  if (host && value) records.push({ type: 'TXT', name: host.endsWith(d.Name) ? host : `${host}.${d.Name}`, value, purpose: 'dkim' })
  if (d.ReturnPathDomain) records.push({ type: 'CNAME', name: d.ReturnPathDomain, value: d.ReturnPathDomainCNAMEValue ?? 'pm.mtasv.net', purpose: 'return_path' })
  return {
    providerDomainId: String(d.ID),
    status: d.DKIMVerified && (!d.ReturnPathDomain || d.ReturnPathDomainVerified) ? 'verified' : 'pending',
    records,
    details: { dkimVerified: d.DKIMVerified, returnPathVerified: d.ReturnPathDomainVerified },
  }
}

const EVENTS: Record<string, DeliveryEventType> = { Delivery: 'delivered', Bounce: 'bounced', SpamComplaint: 'complained' }

function verifyHook(request: WebhookRequest, secret: string) {
  try {
    verifyBasicAuth(header(request, 'authorization'), 'relaynest', secret)
  } catch (error) {
    throw new WebhookVerificationError((error as Error).message)
  }
}

export const postmarkDefinition: ProviderDefinition<PostmarkConfig, EmailProvider> = {
  key: 'postmark',
  kind: 'email',
  displayName: 'Postmark',
  maturity: 'stable',
  docsUrl: 'https://postmarkapp.com/developer',
  description: 'Transactional sending, domain DKIM/Return-Path verification (account token), inbound parsing with raw email, and delivery/bounce webhooks.',
  limitations: [
    'Postmark does not sign webhooks: Relaynest protects them with HTTP Basic credentials embedded in the URL (use HTTPS).',
    'Sending uses structured fields (no raw MIME); Postmark sets its own Message-ID.',
    'Domain management requires an account API token in addition to the server token.',
    'Native SMTP credentials are per server token and cannot be scoped to a sender: use the Relaynest SMTP gateway.',
  ],
  configFields: [
    { key: 'serverToken', type: 'secret', required: true },
    { key: 'accountToken', type: 'secret', required: false },
    { key: 'messageStream', type: 'string', required: false, default: 'outbound' },
    { key: 'receivingEnabled', type: 'boolean', required: false, default: false },
  ],
  configSchema: schema as never,
  secretFields: ['serverToken', 'accountToken'],
  create(config, ctx) {
    const server = new RestClient('postmark', 'https://api.postmarkapp.com', ctx, { 'X-Postmark-Server-Token': config.serverToken })
    const account = config.accountToken ? new RestClient('postmark', 'https://api.postmarkapp.com', ctx, { 'X-Postmark-Account-Token': config.accountToken }) : null
    const requireAccount = () => {
      if (!account) throw new UnsupportedFeatureError('postmark', 'domain management without an account token')
      return account
    }
    return {
      key: 'postmark',
      capabilities: capabilities({
        canSend: true,
        canReceive: config.receivingEnabled,
        supportsInboundWebhooks: config.receivingEnabled,
        supportsInboundRawMime: config.receivingEnabled,
        supportsDomainVerification: Boolean(account),
        supportsDeliveryEvents: true,
        supportsBounceEvents: true,
      }),
      healthCheck: () => timed(async () => {
        const s = await server.request<{ Name: string }>('/server')
        return `Server "${s.Name}" reachable`
      }),
      sending: {
        async send(message) {
          const headers = Object.entries(message.headers).map(([Name, Value]) => ({ Name, Value }))
          const res = await server.request<{ MessageID: string; ErrorCode: number; Message: string }>('/email', {
            method: 'POST',
            body: {
              From: message.from,
              To: joinAddresses(message.to),
              Cc: message.cc.length ? joinAddresses(message.cc) : undefined,
              Bcc: message.bcc.length ? joinAddresses(message.bcc) : undefined,
              ReplyTo: message.replyTo.length ? joinAddresses(message.replyTo) : undefined,
              Subject: message.subject,
              HtmlBody: message.html,
              TextBody: message.text,
              Headers: headers,
              MessageStream: config.messageStream,
              Metadata: { relaynest_message_id: message.relaynestMessageId },
              Attachments: message.attachments.map((a) => ({ Name: a.filename, Content: a.content.toString('base64'), ContentType: a.contentType, ContentID: a.contentId ? `cid:${a.contentId}` : undefined })),
            },
          })
          if (res.ErrorCode !== 0) throw new Error(`Postmark error ${res.ErrorCode}: ${res.Message}`)
          return { providerMessageId: res.MessageID }
        },
      },
      domains: account
        ? {
            async registerDomain(domain, options) {
              const d = await requireAccount().request<PostmarkDomain>('/domains', { method: 'POST', body: { Name: domain, ReturnPathDomain: options.mailFromDomain } })
              return toRegistration(d)
            },
            async getDomain(_d, id) {
              return toRegistration(await requireAccount().request<PostmarkDomain>(`/domains/${id}`))
            },
            async verifyDomain(_d, id) {
              await requireAccount().request(`/domains/${id}/verifyDkim`, { method: 'PUT' })
              const d = await requireAccount().request<PostmarkDomain>(`/domains/${id}`)
              if (d.ReturnPathDomain) await requireAccount().request(`/domains/${id}/verifyReturnPath`, { method: 'PUT' })
              return toRegistration(await requireAccount().request<PostmarkDomain>(`/domains/${id}`))
            },
            async removeDomain(_d, id) {
              await requireAccount().request(`/domains/${id}`, { method: 'DELETE' })
            },
          }
        : undefined,
      receiving: config.receivingEnabled
        ? {
            mode: 'webhook',
            requiredInboundDnsRecords: (domain) => [{ type: 'MX', name: domain, value: 'inbound.postmarkapp.com', priority: 10, purpose: 'mx' }],
            async verifyInboundWebhook(request, secret) {
              verifyHook(request, secret)
            },
            async parseInboundWebhook(request) {
              const p = request.body as {
                MessageID: string; From: string; OriginalRecipient?: string; ToFull?: Array<{ Email: string }>; CcFull?: Array<{ Email: string }>; BccFull?: Array<{ Email: string }>
                Subject: string; Date: string; TextBody?: string; HtmlBody?: string; RawEmail?: string; ReplyTo?: string
                Headers?: Array<{ Name: string; Value: string }>; Attachments?: Array<{ Name: string; Content: string; ContentType: string; ContentID?: string }>
              }
              const recipients = p.OriginalRecipient ? [p.OriginalRecipient] : [...(p.ToFull ?? []), ...(p.CcFull ?? []), ...(p.BccFull ?? [])].map((r) => r.Email)
              let raw: Buffer
              if (p.RawEmail) raw = Buffer.from(p.RawEmail, 'utf8')
              else {
                // RawEmailEnabled is off: rebuild a faithful MIME message from the parsed fields.
                const original = (name: string) => p.Headers?.find((h) => h.Name.toLowerCase() === name)?.Value
                raw = await buildMime({
                  from: p.From,
                  to: (p.ToFull ?? []).map((r) => r.Email),
                  cc: (p.CcFull ?? []).map((r) => r.Email),
                  subject: p.Subject,
                  text: p.TextBody,
                  html: p.HtmlBody,
                  replyTo: p.ReplyTo ? [p.ReplyTo] : undefined,
                  messageId: original('message-id') ?? `<${p.MessageID}@inbound.postmarkapp.com>`,
                  inReplyTo: original('in-reply-to'),
                  date: new Date(p.Date),
                  attachments: (p.Attachments ?? []).map((a) => ({ filename: a.Name, contentType: a.ContentType, content: Buffer.from(a.Content, 'base64'), contentId: a.ContentID?.replace(/^cid:/, '') })),
                })
              }
              return [{ externalId: p.MessageID, recipients: recipients.map((r) => r.toLowerCase()), sender: p.From, rawMime: raw, receivedAt: new Date() }]
            },
            async configureInboundRoute(setup) {
              const url = new URL(setup.webhookUrl)
              url.username = 'relaynest'
              url.password = setup.webhookSecret
              await server.request('/server', { method: 'PUT', body: { InboundHookUrl: url.toString(), InboundDomain: setup.domain, RawEmailEnabled: true } })
              return { externalRef: setup.domain, notes: ['Postmark server updated: inbound hook URL, inbound domain and raw email enabled.'] }
            },
          }
        : undefined,
      events: {
        async parseDeliveryWebhook(request, secret) {
          if (!secret) throw new WebhookVerificationError('Postmark webhooks require basic authentication credentials')
          verifyHook(request, secret)
          const p = request.body as { RecordType: string; MessageID: string; ID?: number; Recipient?: string; Email?: string; DeliveredAt?: string; BouncedAt?: string; Type?: string; TypeCode?: number; Description?: string; Details?: string }
          const type = EVENTS[p.RecordType]
          if (!type) return []
          const trace = header(request, 'x-pm-webhook-trace-id')
          const transient = p.RecordType === 'Bounce' && [2, 4096, 16, 1024].includes(p.TypeCode ?? 0)
          return [{
            externalEventId: trace ?? `${p.RecordType}:${p.ID ?? p.MessageID}:${p.Recipient ?? p.Email ?? ''}`,
            providerMessageId: p.MessageID,
            type: transient ? 'deferred' : type,
            recipient: (p.Recipient ?? p.Email)?.toLowerCase(),
            occurredAt: new Date(p.DeliveredAt ?? p.BouncedAt ?? Date.now()),
            bounceType: p.RecordType === 'Bounce' ? (transient ? 'transient' : 'permanent') : undefined,
            description: p.Description ?? p.Details,
            raw: p,
          }]
        },
      },
    }
  },
}
