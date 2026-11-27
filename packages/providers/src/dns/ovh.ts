import { createHash } from 'node:crypto'
import { z } from 'zod'
import { ProviderError, type DnsProvider, type DnsRecord, type DnsRecordInput, type DnsZone, type ProviderContext, type ProviderDefinition } from '@relaynest/provider-contracts'
import { RestClient, timed } from '../util.js'
import { bestZone } from './common.js'

const ENDPOINTS = { 'ovh-eu': 'https://eu.api.ovh.com/1.0', 'ovh-ca': 'https://ca.api.ovh.com/1.0', 'ovh-us': 'https://api.us.ovhcloud.com/1.0' } as const

const schema = z.object({
  endpoint: z.enum(['ovh-eu', 'ovh-ca', 'ovh-us']).default('ovh-eu'),
  applicationKey: z.string().min(8),
  applicationSecret: z.string().min(8),
  consumerKey: z.string().min(8),
  readOnly: z.boolean().default(true),
})
type Cfg = z.infer<typeof schema>

interface OvhRecord { id: number; fieldType: string; subDomain: string; target: string; ttl: number; zone: string }

/** Signs OVH API calls: "$1$" + SHA1(AS+CK+METHOD+URL+BODY+TIMESTAMP). */
export function ovhSignature(input: { applicationSecret: string; consumerKey: string; method: string; url: string; body: string; timestamp: number }): string {
  const data = [input.applicationSecret, input.consumerKey, input.method, input.url, input.body, input.timestamp].join('+')
  return `$1$${createHash('sha1').update(data).digest('hex')}`
}

class OvhClient {
  #offset: number | null = null
  readonly base: string
  constructor(private readonly config: Cfg, private readonly ctx: ProviderContext) {
    this.base = ENDPOINTS[config.endpoint]
  }

  async #time(): Promise<number> {
    if (this.#offset === null) {
      const res = await this.ctx.fetch(`${this.base}/auth/time`)
      const server = Number(await res.text())
      this.#offset = server - Math.floor(Date.now() / 1000)
    }
    return Math.floor(Date.now() / 1000) + this.#offset
  }

  async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const url = `${this.base}${path}`
    const payload = body === undefined ? '' : JSON.stringify(body)
    const timestamp = await this.#time()
    const signature = ovhSignature({ applicationSecret: this.config.applicationSecret, consumerKey: this.config.consumerKey, method, url, body: payload, timestamp })
    const client = new RestClient('ovh', '', this.ctx, {
      'X-Ovh-Application': this.config.applicationKey,
      'X-Ovh-Consumer': this.config.consumerKey,
      'X-Ovh-Timestamp': String(timestamp),
      'X-Ovh-Signature': signature,
    })
    return client.request<T>(url, { method, body })
  }
}

export const ovhDnsDefinition: ProviderDefinition<Cfg, DnsProvider> = {
  key: 'ovh',
  kind: 'dns',
  displayName: 'OVHcloud DNS',
  maturity: 'stable',
  docsUrl: 'https://help.ovhcloud.com/csm/en-gb-api-getting-started-ovhcloud-api',
  description: 'OVHcloud DNS zones through the signed OVH API (application key/secret and consumer key).',
  limitations: ['The consumer key must grant GET (and for writes POST/PUT/DELETE) on /domain/zone/*. Zones are refreshed after each change.'],
  configFields: [
    { key: 'endpoint', type: 'select', required: true, default: 'ovh-eu', options: [ { value: 'ovh-eu', label: 'OVH Europe' }, { value: 'ovh-ca', label: 'OVH Canada' }, { value: 'ovh-us', label: 'OVHcloud US' } ] },
    { key: 'applicationKey', type: 'string', required: true },
    { key: 'applicationSecret', type: 'secret', required: true },
    { key: 'consumerKey', type: 'secret', required: true },
    { key: 'readOnly', type: 'boolean', required: false, default: true },
  ],
  configSchema: schema as never,
  secretFields: ['applicationSecret', 'consumerKey'],
  create(config, ctx) {
    const api = new OvhClient(config, ctx)
    const guard = () => {
      if (config.readOnly) throw new ProviderError('ovh', 'permission_denied', 'This DNS connection is read-only')
    }
    const sub = (name: string, zone: DnsZone) => (name === zone.name ? '' : name.slice(0, -(zone.name.length + 1)))
    const target = (r: DnsRecordInput) => (r.type === 'MX' ? `${r.priority ?? 10} ${r.value.replace(/\.?$/, '.')}` : r.type === 'CNAME' ? r.value.replace(/\.?$/, '.') : r.value)
    const toRecord = (r: OvhRecord, zone: DnsZone): DnsRecord => {
      const name = r.subDomain ? `${r.subDomain}.${zone.name}` : zone.name
      if (r.fieldType === 'MX') {
        const [p, host] = r.target.split(/\s+/)
        return { id: String(r.id), type: 'MX', name, value: (host ?? '').replace(/\.$/, ''), priority: Number(p), ttl: r.ttl }
      }
      return { id: String(r.id), type: r.fieldType, name, value: r.target.replace(/^"|"$/g, '').replace(/\.$/, ''), ttl: r.ttl }
    }
    const refresh = (zone: DnsZone) => api.call('POST', `/domain/zone/${zone.name}/refresh`)
    const provider: DnsProvider = {
      key: 'ovh',
      readOnly: config.readOnly,
      capabilities: { canListZones: true, canReadRecords: true, canWriteRecords: !config.readOnly },
      healthCheck: () => timed(async () => {
        const zones = await api.call<string[]>('GET', '/domain/zone')
        return `${zones.length} zone(s) accessible`
      }),
      async listZones() {
        const zones = await api.call<string[]>('GET', '/domain/zone')
        return zones.map((name) => ({ id: name, name }))
      },
      async findZone(domain) {
        return bestZone(await provider.listZones(), domain)
      },
      async listRecords(zone, name) {
        const query = name !== undefined ? `?subDomain=${encodeURIComponent(sub(name, zone))}` : ''
        const ids = await api.call<number[]>('GET', `/domain/zone/${zone.name}/record${query}`)
        const records = await Promise.all(ids.slice(0, 500).map((id) => api.call<OvhRecord>('GET', `/domain/zone/${zone.name}/record/${id}`)))
        return records.map((r) => toRecord(r, zone))
      },
      async createRecord(zone, record) {
        guard()
        const created = await api.call<OvhRecord>('POST', `/domain/zone/${zone.name}/record`, { fieldType: record.type, subDomain: sub(record.name, zone), target: target(record), ttl: record.ttl ?? 3600 })
        await refresh(zone)
        return toRecord(created, zone)
      },
      async updateRecord(zone, id, record) {
        guard()
        await api.call('PUT', `/domain/zone/${zone.name}/record/${id}`, { subDomain: sub(record.name, zone), target: target(record), ttl: record.ttl ?? 3600 })
        await refresh(zone)
        return toRecord(await api.call<OvhRecord>('GET', `/domain/zone/${zone.name}/record/${id}`), zone)
      },
      async deleteRecord(zone, id) {
        guard()
        await api.call('DELETE', `/domain/zone/${zone.name}/record/${id}`)
        await refresh(zone)
      },
    }
    return provider
  },
}
