import { z } from 'zod'
import { PublicDnsLookup } from '@relaynest/core'
import { ProviderError, type DnsProvider, type DnsRecord, type ProviderDefinition } from '@relaynest/provider-contracts'
import { timed } from '../util.js'

const schema = z.object({ resolvers: z.string().default('1.1.1.1,8.8.8.8') })
type Cfg = z.infer<typeof schema>

export const manualDnsDefinition: ProviderDefinition<Cfg, DnsProvider> = {
  key: 'manual',
  kind: 'dns',
  displayName: 'Manual DNS',
  maturity: 'stable',
  docsUrl: 'https://github.com/relaynest/relaynest/blob/main/docs/dns.md',
  description: 'You publish records yourself at any DNS host; Relaynest reads public DNS to verify them.',
  limitations: ['Relaynest cannot create or change records; it only shows the exact records to publish and checks propagation.'],
  configFields: [{ key: 'resolvers', type: 'string', required: false, default: '1.1.1.1,8.8.8.8' }],
  configSchema: schema as never,
  secretFields: [],
  create(config) {
    const lookup = new PublicDnsLookup(config.resolvers.split(',').map((s) => s.trim()).filter(Boolean))
    const unsupported = () => {
      throw new ProviderError('manual', 'unsupported', 'Manual DNS cannot modify records; publish them at your DNS host')
    }
    return {
      key: 'manual',
      readOnly: true,
      capabilities: { canListZones: false, canReadRecords: true, canWriteRecords: false },
      healthCheck: () => timed(async () => {
        await lookup.ns('iana.org')
        return 'Public resolvers reachable'
      }),
      listZones: async () => [],
      findZone: async (domain) => ({ id: domain, name: domain }),
      async listRecords(_zone, name) {
        if (!name) return []
        const [mx, txt, cname] = await Promise.all([lookup.mx(name), lookup.txt(name), lookup.cname(name)])
        const out: DnsRecord[] = [
          ...mx.map((m, i) => ({ id: `mx-${i}`, type: 'MX', name, value: m.exchange, priority: m.priority })),
          ...txt.map((t, i) => ({ id: `txt-${i}`, type: 'TXT', name, value: t })),
          ...cname.map((c, i) => ({ id: `cname-${i}`, type: 'CNAME', name, value: c })),
        ]
        return out
      },
      createRecord: async () => unsupported(),
      updateRecord: async () => unsupported(),
      deleteRecord: async () => unsupported(),
    }
  },
}
