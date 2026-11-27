import { z } from 'zod'
import { ProviderError, type MailboxProvider, type ProviderDefinition } from '@relaynest/provider-contracts'
import { RestClient, timed } from '../util.js'

const schema = z.object({
  baseUrl: z.string().url(),
  apiKey: z.string().min(8),
  imapHost: z.string().min(1),
  imapPort: z.coerce.number().int().default(993),
  imapSecurity: z.enum(['tls', 'starttls']).default('tls'),
  submissionHost: z.string().optional(),
  submissionPort: z.coerce.number().int().default(465),
  submissionSecurity: z.enum(['tls', 'starttls']).default('tls'),
})
type Cfg = z.infer<typeof schema>

type JmapResponse = { methodResponses: Array<[string, Record<string, unknown>, string]> }
const USING = ['urn:ietf:params:jmap:core', 'urn:stalwart:jmap']

/**
 * Stalwart Mail Server through its JMAP management API (`/jmap/`, `x:Domain/*`
 * and `x:Account/*` methods, API key bearer auth). Stalwart hosts real
 * mailboxes, so the IMAP credentials it issues are genuine.
 */
export class StalwartClient {
  constructor(private readonly api: RestClient) {}

  async call(method: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const res = await this.api.request<JmapResponse>('/jmap/', { method: 'POST', body: { using: USING, methodCalls: [[method, args, 'c1']] } })
    const [name, result] = res.methodResponses[0] ?? []
    if (name === 'error' || !result) throw new ProviderError('stalwart', 'invalid_request', `Stalwart ${method} failed: ${JSON.stringify(result ?? {})}`)
    const notCreated = result.notCreated as Record<string, { description?: string; type?: string }> | undefined
    const notUpdated = result.notUpdated as Record<string, { description?: string }> | undefined
    const notDestroyed = result.notDestroyed as Record<string, { description?: string }> | undefined
    const failure = Object.values({ ...notCreated, ...notUpdated, ...notDestroyed })[0]
    if (failure) throw new ProviderError('stalwart', 'rejected', `Stalwart ${method}: ${failure.description ?? JSON.stringify(failure)}`)
    return result
  }

  async findDomainId(name: string): Promise<string | null> {
    const q = await this.call('x:Domain/query', { filter: { name } })
    return ((q.ids as string[] | undefined) ?? [])[0] ?? null
  }
}

function splitAddress(address: string) {
  const at = address.lastIndexOf('@')
  return { local: address.slice(0, at), domain: address.slice(at + 1) }
}

export const stalwartDefinition: ProviderDefinition<Cfg, MailboxProvider> = {
  key: 'stalwart',
  kind: 'mailbox',
  displayName: 'Stalwart Mail Server',
  maturity: 'stable',
  docsUrl: 'https://stalw.art/docs/management/',
  description: 'Provision domains, mailboxes, aliases and passwords on a Stalwart server, which provides genuine IMAP and SMTP submission.',
  limitations: [
    'Requires Stalwart with the JMAP management API and an API key holding sysDomain* and sysAccount* permissions.',
    'Mail must actually reach Stalwart (MX or forwarding) for messages to appear in IMAP.',
    'Optional: Relaynest works without Stalwart; it is only needed for real IMAP mailboxes.',
  ],
  configFields: [
    { key: 'baseUrl', type: 'url', required: true, placeholder: 'https://mail.example.net' },
    { key: 'apiKey', type: 'secret', required: true, placeholder: 'API_...' },
    { key: 'imapHost', type: 'string', required: true },
    { key: 'imapPort', type: 'number', required: false, default: 993 },
    { key: 'imapSecurity', type: 'select', required: false, default: 'tls', options: [ { value: 'tls', label: 'Implicit TLS' }, { value: 'starttls', label: 'STARTTLS' } ] },
    { key: 'submissionHost', type: 'string', required: false },
    { key: 'submissionPort', type: 'number', required: false, default: 465 },
    { key: 'submissionSecurity', type: 'select', required: false, default: 'tls', options: [ { value: 'tls', label: 'Implicit TLS' }, { value: 'starttls', label: 'STARTTLS' } ] },
  ],
  configSchema: schema as never,
  secretFields: ['apiKey'],
  create(config, ctx) {
    const api = new RestClient('stalwart', config.baseUrl.replace(/\/$/, ''), ctx, { Authorization: `Bearer ${config.apiKey}` })
    const jmap = new StalwartClient(api)
    const domainId = async (domain: string) => {
      const id = await jmap.findDomainId(domain)
      if (!id) throw new ProviderError('stalwart', 'not_found', `Domain ${domain} is not provisioned on Stalwart`)
      return id
    }
    const aliasList = async (aliases: string[]) =>
      Promise.all(aliases.map(async (a) => { const p = splitAddress(a); return { name: p.local, domainId: await domainId(p.domain), enable: true } }))
    return {
      key: 'stalwart',
      capabilities: { provisionDomains: true, provisionMailboxes: true, manageAliases: true, imapAccess: true, smtpSubmission: Boolean(config.submissionHost), syncMessages: false },
      healthCheck: () => timed(async () => {
        const live = await ctx.fetch(`${config.baseUrl.replace(/\/$/, '')}/healthz/ready`)
        if (!live.ok) throw new Error(`Stalwart not ready (${live.status})`)
        await jmap.call('x:Domain/query', { filter: {} })
        return 'Stalwart ready and management API authorized'
      }),
      getEndpoints: () => ({
        imap: { host: config.imapHost, port: config.imapPort, security: config.imapSecurity },
        smtpSubmission: config.submissionHost ? { host: config.submissionHost, port: config.submissionPort, security: config.submissionSecurity } : undefined,
      }),
      async ensureDomain(domain) {
        const existing = await jmap.findDomainId(domain)
        if (existing) return { externalId: existing }
        const res = await jmap.call('x:Domain/set', { create: { d1: { name: domain, description: 'Managed by Relaynest' } } })
        const created = (res.created as Record<string, { id: string }>).d1
        return { externalId: created!.id }
      },
      async createMailbox({ address, password, displayName, aliases }) {
        const { local, domain } = splitAddress(address)
        const res = await jmap.call('x:Account/set', {
          create: {
            a1: {
              '@type': 'User',
              name: local,
              domainId: await domainId(domain),
              description: displayName ?? 'Managed by Relaynest',
              credentials: [{ '@type': 'Password', secret: password }],
              aliases: await aliasList(aliases),
            },
          },
        })
        const created = (res.created as Record<string, { id: string }>).a1
        return { externalId: created!.id, address, username: address }
      },
      async setMailboxPassword(externalId, password) {
        await jmap.call('x:Account/set', { update: { [externalId]: { credentials: [{ '@type': 'Password', secret: password }] } } })
      },
      async setAliases(externalId, aliases) {
        await jmap.call('x:Account/set', { update: { [externalId]: { aliases: await aliasList(aliases) } } })
      },
      async deleteMailbox(externalId) {
        await jmap.call('x:Account/set', { destroy: [externalId] })
      },
    }
  },
}
