import { z } from 'zod'
import { ProviderError, type DnsProvider, type DnsRecord, type DnsRecordInput, type DnsZone, type ProviderDefinition } from '@relaynest/provider-contracts'
import { RestClient, timed } from '../util.js'
import { bestZone } from './common.js'

const schema = z.object({ apiToken: z.string().min(20), readOnly: z.boolean().default(true) })
type Cfg = z.infer<typeof schema>

interface CfRecord { id: string; type: string; name: string; content: string; ttl: number; priority?: number }
interface CfList<T> { result: T[]; result_info?: { page: number; total_pages: number } }

const toRecord = (r: CfRecord): DnsRecord => ({ id: r.id, type: r.type, name: r.name, value: r.content.replace(/^"|"$/g, ''), ttl: r.ttl, priority: r.priority })

export const cloudflareDnsDefinition: ProviderDefinition<Cfg, DnsProvider> = {
  key: 'cloudflare',
  kind: 'dns',
  displayName: 'Cloudflare DNS',
  maturity: 'stable',
  docsUrl: 'https://developers.cloudflare.com/api/resources/dns/',
  description: 'List zones and read, create, update or delete records with a scoped API token (Zone:DNS:Edit, Zone:Zone:Read).',
  limitations: ['Writes are disabled in read-only mode; every write requires explicit confirmation in Relaynest.'],
  configFields: [
    { key: 'apiToken', type: 'secret', required: true },
    { key: 'readOnly', type: 'boolean', required: false, default: true },
  ],
  configSchema: schema as never,
  secretFields: ['apiToken'],
  create(config, ctx) {
    const api = new RestClient('cloudflare-dns', 'https://api.cloudflare.com/client/v4', ctx, { Authorization: `Bearer ${config.apiToken}` })
    const guard = () => {
      if (config.readOnly) throw new ProviderError('cloudflare-dns', 'permission_denied', 'This DNS connection is read-only')
    }
    const body = (r: DnsRecordInput) => ({ type: r.type, name: r.name, content: r.value, ttl: r.ttl ?? 1, priority: r.type === 'MX' ? r.priority ?? 10 : undefined })
    const provider: DnsProvider = {
      key: 'cloudflare',
      readOnly: config.readOnly,
      capabilities: { canListZones: true, canReadRecords: true, canWriteRecords: !config.readOnly },
      healthCheck: () => timed(async () => {
        const r = await api.request<{ result: { status: string } }>('/user/tokens/verify')
        return `Token ${r.result.status}`
      }),
      async listZones() {
        const zones: DnsZone[] = []
        let page = 1
        for (;;) {
          const res = await api.request<CfList<{ id: string; name: string }>>('/zones', { query: { page, per_page: 50 } })
          zones.push(...res.result.map((z) => ({ id: z.id, name: z.name })))
          if (!res.result_info || page >= res.result_info.total_pages) break
          page++
        }
        return zones
      },
      async findZone(domain) {
        return bestZone(await provider.listZones(), domain)
      },
      async listRecords(zone, name) {
        const res = await api.request<CfList<CfRecord>>(`/zones/${zone.id}/dns_records`, { query: { per_page: 500, name } })
        return res.result.map(toRecord)
      },
      async createRecord(zone, record) {
        guard()
        const res = await api.request<{ result: CfRecord }>(`/zones/${zone.id}/dns_records`, { method: 'POST', body: body(record) })
        return toRecord(res.result)
      },
      async updateRecord(zone, id, record) {
        guard()
        const res = await api.request<{ result: CfRecord }>(`/zones/${zone.id}/dns_records/${id}`, { method: 'PUT', body: body(record) })
        return toRecord(res.result)
      },
      async deleteRecord(zone, id) {
        guard()
        await api.request(`/zones/${zone.id}/dns_records/${id}`, { method: 'DELETE' })
      },
    }
    return provider
  },
}
