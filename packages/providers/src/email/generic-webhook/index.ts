import { z } from 'zod'
import type { EmailProvider, ProviderDefinition } from '@relaynest/provider-contracts'
import { capabilities } from '../../util.js'
import { parseRawMimeWebhook, verifyRawMimeWebhook } from './parse.js'

export { parseRawMimeWebhook, verifyRawMimeWebhook } from './parse.js'

const schema = z.object({ description: z.string().optional() })

export const genericWebhookDefinition: ProviderDefinition<z.infer<typeof schema>, EmailProvider> = {
  key: 'generic-webhook',
  kind: 'email',
  displayName: 'Generic inbound webhook',
  maturity: 'stable',
  docsUrl: 'https://github.com/relaynest/relaynest/blob/main/docs/providers.md#generic-inbound-webhook',
  description: 'Receive raw MIME messages from any MTA, script or service through an HMAC-signed HTTP endpoint.',
  limitations: [
    'Receiving only: this connector cannot send email.',
    'Your MTA or script is responsible for retrying when Relaynest is unavailable (non-2xx responses).',
  ],
  configFields: [{ key: 'description', type: 'string', required: false }],
  configSchema: schema as never,
  secretFields: [],
  create() {
    return {
      key: 'generic-webhook',
      capabilities: capabilities({ canReceive: true, supportsInboundWebhooks: true, supportsInboundRawMime: true }),
      healthCheck: async () => ({ ok: true, latencyMs: 0, message: 'Passive webhook receiver' }),
      receiving: {
        mode: 'webhook',
        requiredInboundDnsRecords: () => [],
        verifyInboundWebhook: async (request, secret) => verifyRawMimeWebhook(request, secret),
        parseInboundWebhook: async (request) => parseRawMimeWebhook(request),
        inboundSetupInstructions: (setup) => [
          `POST the raw RFC 5322 message to ${setup.webhookUrl} with Content-Type: message/rfc822.`,
          'Send the envelope recipients in the x-relaynest-recipients header (comma-separated).',
          'Sign the request: x-relaynest-signature: t=<unix>,v1=<hex HMAC-SHA256(secret, "<unix>." + body)>.',
          'Retry on any non-2xx response; Relaynest deduplicates identical deliveries.',
        ],
      },
    }
  },
}
