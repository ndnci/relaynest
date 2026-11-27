import { z } from 'zod'
import { ProviderError, type EmailProvider, type ProviderDefinition, type RequiredDnsRecord } from '@relaynest/provider-contracts'
import { RestClient, capabilities, timed } from '../../util.js'
import { parseRawMimeWebhook, verifyRawMimeWebhook } from '../generic-webhook/parse.js'
import { CLOUDFLARE_EMAIL_WORKER } from './worker-script.js'

const schema = z.object({
  apiToken: z.string().min(20),
  accountId: z.string().regex(/^[a-f0-9]{32}$/, 'Cloudflare account IDs are 32 hex characters'),
  sendingEnabled: z.boolean().default(true),
  receivingEnabled: z.boolean().default(false),
  workerScriptName: z.string().regex(/^[a-z0-9-]{1,63}$/).default('relaynest-inbound'),
})
type CloudflareConfig = z.infer<typeof schema>

interface CfEnvelope<T> { success: boolean; errors: Array<{ code: number; message: string }>; result: T }

export const cloudflareEmailDefinition: ProviderDefinition<CloudflareConfig, EmailProvider> = {
  key: 'cloudflare',
  kind: 'email',
  displayName: 'Cloudflare Email Service',
  maturity: 'beta',
  docsUrl: 'https://developers.cloudflare.com/email-service/',
  description: 'Email Sending REST API (beta) and Email Routing with a Relaynest Email Worker that forwards raw MIME to Relaynest.',
  limitations: [
    'Email Sending is in beta. On the Free plan it only delivers to verified destination addresses.',
    'Email Routing requires the domain to use Cloudflare DNS.',
    'Maximum message size is 25 MiB; at most 50 recipients and 32 attachments per message.',
    'Receiving uses a Cloudflare Worker deployed by Relaynest; the Worker rejects mail when Relaynest returns 4xx and defers on 5xx.',
    'No SMTP credentials are offered: use the Relaynest SMTP gateway.',
  ],
  configFields: [
    { key: 'apiToken', type: 'secret', required: true },
    { key: 'accountId', type: 'string', required: true },
    { key: 'sendingEnabled', type: 'boolean', required: false, default: true },
    { key: 'receivingEnabled', type: 'boolean', required: false, default: false },
    { key: 'workerScriptName', type: 'string', required: false, default: 'relaynest-inbound', showWhen: { field: 'receivingEnabled', equals: [true] } },
  ],
  configSchema: schema as never,
  secretFields: ['apiToken'],
  create(config, ctx) {
    const api = new RestClient('cloudflare', 'https://api.cloudflare.com/client/v4', ctx, { Authorization: `Bearer ${config.apiToken}` })
    const zoneFor = async (domain: string): Promise<string> => {
      const labels = domain.split('.')
      for (let i = 0; i < labels.length - 1; i++) {
        const name = labels.slice(i).join('.')
        const res = await api.request<CfEnvelope<Array<{ id: string }>>>('/zones', { query: { name } })
        if (res.result[0]) return res.result[0].id
      }
      throw new ProviderError('cloudflare', 'not_found', `No Cloudflare zone found for ${domain}`)
    }
    return {
      key: 'cloudflare',
      capabilities: capabilities({
        canSend: config.sendingEnabled,
        canReceive: config.receivingEnabled,
        supportsInboundWebhooks: config.receivingEnabled,
        supportsInboundRawMime: config.receivingEnabled,
      }),
      healthCheck: () => timed(async () => {
        const res = await api.request<CfEnvelope<{ status: string }>>('/user/tokens/verify')
        return `API token ${res.result.status}`
      }),
      sending: config.sendingEnabled
        ? {
            async send(message) {
              const total = message.to.length + message.cc.length + message.bcc.length
              if (total > 50) throw new ProviderError('cloudflare', 'invalid_request', 'Cloudflare allows at most 50 recipients per message')
              const res = await api.request<CfEnvelope<{ message_id: string }>>(`/accounts/${config.accountId}/email/sending/send`, {
                method: 'POST',
                body: {
                  from: message.from,
                  to: message.to.length === 1 ? message.to[0] : message.to,
                  cc: message.cc.length ? message.cc : undefined,
                  bcc: message.bcc.length ? message.bcc : undefined,
                  reply_to: message.replyTo[0],
                  subject: message.subject,
                  html: message.html,
                  text: message.text,
                  headers: message.headers,
                  attachments: message.attachments.map((a) => ({ content: a.content.toString('base64'), filename: a.filename, type: a.contentType, disposition: a.inline ? 'inline' : 'attachment' })),
                },
              })
              if (!res.success) throw new ProviderError('cloudflare', 'rejected', res.errors.map((e) => `${e.code}: ${e.message}`).join('; '))
              return { providerMessageId: res.result.message_id.replace(/^<|>$/g, '') }
            },
          }
        : undefined,
      receiving: config.receivingEnabled
        ? {
            mode: 'webhook',
            requiredInboundDnsRecords: (domain): RequiredDnsRecord[] => [
              { type: 'MX', name: domain, value: 'route1.mx.cloudflare.net', priority: 13, purpose: 'mx' },
              { type: 'MX', name: domain, value: 'route2.mx.cloudflare.net', priority: 86, purpose: 'mx' },
              { type: 'MX', name: domain, value: 'route3.mx.cloudflare.net', priority: 24, purpose: 'mx' },
              { type: 'TXT', name: domain, value: 'v=spf1 include:_spf.mx.cloudflare.net ~all', purpose: 'spf', spfMechanism: 'include:_spf.mx.cloudflare.net' },
            ],
            verifyInboundWebhook: async (request, secret) => verifyRawMimeWebhook(request, secret),
            parseInboundWebhook: async (request) => parseRawMimeWebhook(request),
            async configureInboundRoute(setup) {
              const form = new FormData()
              form.append('metadata', new Blob([JSON.stringify({
                main_module: 'worker.js',
                compatibility_date: '2025-09-01',
                bindings: [
                  { type: 'plain_text', name: 'RELAYNEST_WEBHOOK_URL', text: setup.webhookUrl },
                  { type: 'secret_text', name: 'RELAYNEST_SECRET', text: setup.webhookSecret },
                ],
              })], { type: 'application/json' }))
              form.append('worker.js', new Blob([CLOUDFLARE_EMAIL_WORKER], { type: 'application/javascript+module' }), 'worker.js')
              await api.request(`/accounts/${config.accountId}/workers/scripts/${config.workerScriptName}`, { method: 'PUT', form })
              const zoneId = await zoneFor(setup.domain)
              await api.request(`/zones/${zoneId}/email/routing/rules`, {
                method: 'POST',
                body: {
                  name: `Relaynest ${setup.domain}`,
                  enabled: true,
                  priority: 0,
                  matchers: [{ type: 'all' }],
                  actions: [{ type: 'worker', value: [config.workerScriptName] }],
                },
              }).catch(async () => {
                await api.request(`/zones/${zoneId}/email/routing/rules/catch_all`, {
                  method: 'PUT',
                  body: { enabled: true, matchers: [{ type: 'all' }], actions: [{ type: 'worker', value: [config.workerScriptName] }] },
                })
              })
              return {
                externalRef: `${zoneId}:${config.workerScriptName}`,
                notes: [
                  `Worker "${config.workerScriptName}" deployed and routed for ${setup.domain}.`,
                  'Enable Email Routing for the zone in Cloudflare if it is not active yet; Cloudflare manages its MX records.',
                ],
              }
            },
          }
        : undefined,
    }
  },
}
