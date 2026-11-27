import { z } from 'zod'
import {
  Route53Client,
  ListHostedZonesCommand,
  ListResourceRecordSetsCommand,
  ChangeResourceRecordSetsCommand,
  type ResourceRecordSet,
  type RRType,
} from '@aws-sdk/client-route-53'
import { ProviderError, type DnsProvider, type DnsRecord, type DnsRecordInput, type DnsZone, type ProviderDefinition } from '@relaynest/provider-contracts'
import { awsError } from '../email/aws-ses/errors.js'
import { timed } from '../util.js'
import { bestZone } from './common.js'

const schema = z.object({ accessKeyId: z.string().min(16), secretAccessKey: z.string().min(16), readOnly: z.boolean().default(true) })
type Cfg = z.infer<typeof schema>

const strip = (n: string) => n.replace(/\.$/, '').replace(/\\052/g, '*').toLowerCase()
const formatValue = (type: string, value: string, priority?: number) => {
  if (type === 'TXT') return value.startsWith('"') ? value : `"${value.match(/.{1,255}/g)!.join('" "')}"`
  if (type === 'MX') return `${priority ?? 10} ${value.replace(/\.?$/, '.')}`
  if (type === 'CNAME') return value.replace(/\.?$/, '.')
  return value
}
const parseValue = (type: string, raw: string): { value: string; priority?: number } => {
  if (type === 'TXT') return { value: raw.replace(/^"|"$/g, '').replace(/" "/g, '') }
  if (type === 'MX') {
    const [p, host] = raw.split(/\s+/)
    return { value: strip(host ?? ''), priority: Number(p) }
  }
  return { value: strip(raw) }
}
const recordId = (name: string, type: string, raw: string) => Buffer.from(JSON.stringify([name, type, raw])).toString('base64url')
const decodeId = (id: string) => JSON.parse(Buffer.from(id, 'base64url').toString()) as [string, string, string]

export const route53DnsDefinition: ProviderDefinition<Cfg, DnsProvider> = {
  key: 'route53',
  kind: 'dns',
  displayName: 'Amazon Route 53',
  maturity: 'stable',
  docsUrl: 'https://docs.aws.amazon.com/Route53/latest/APIReference/Welcome.html',
  description: 'Public hosted zones in Route 53. Values are added to or removed from record sets without touching other values.',
  limitations: ['Only public hosted zones are listed. Writes require route53:ChangeResourceRecordSets on the zone.'],
  configFields: [
    { key: 'accessKeyId', type: 'string', required: true },
    { key: 'secretAccessKey', type: 'secret', required: true },
    { key: 'readOnly', type: 'boolean', required: false, default: true },
  ],
  configSchema: schema as never,
  secretFields: ['secretAccessKey'],
  create(config) {
    const client = new Route53Client({ region: 'us-east-1', credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey } })
    const guard = () => {
      if (config.readOnly) throw new ProviderError('route53', 'permission_denied', 'This DNS connection is read-only')
    }
    const getSet = async (zone: DnsZone, name: string, type: string): Promise<ResourceRecordSet | undefined> => {
      const res = await client.send(new ListResourceRecordSetsCommand({ HostedZoneId: zone.id, StartRecordName: name, StartRecordType: type as RRType, MaxItems: 1 }))
      const set = res.ResourceRecordSets?.[0]
      return set && strip(set.Name!) === name.toLowerCase() && set.Type === type ? set : undefined
    }
    const change = async (zone: DnsZone, action: 'UPSERT' | 'DELETE', set: ResourceRecordSet) => {
      await client.send(new ChangeResourceRecordSetsCommand({ HostedZoneId: zone.id, ChangeBatch: { Comment: 'Relaynest', Changes: [{ Action: action, ResourceRecordSet: set }] } }))
    }
    const provider: DnsProvider = {
      key: 'route53',
      readOnly: config.readOnly,
      capabilities: { canListZones: true, canReadRecords: true, canWriteRecords: !config.readOnly },
      healthCheck: () => timed(async () => {
        const res = await client.send(new ListHostedZonesCommand({ MaxItems: 1 }))
        return `${res.HostedZones?.length ? 'Hosted zones accessible' : 'No hosted zones'}`
      }),
      async listZones() {
        try {
          const zones: DnsZone[] = []
          let marker: string | undefined
          do {
            const res = await client.send(new ListHostedZonesCommand({ Marker: marker }))
            for (const z of res.HostedZones ?? []) if (!z.Config?.PrivateZone) zones.push({ id: z.Id!.replace('/hostedzone/', ''), name: strip(z.Name!) })
            marker = res.IsTruncated ? res.NextMarker : undefined
          } while (marker)
          return zones
        } catch (error) {
          throw awsError(error, 'route53')
        }
      },
      async findZone(domain) {
        return bestZone(await provider.listZones(), domain)
      },
      async listRecords(zone, name) {
        try {
          const out: DnsRecord[] = []
          let start: { name?: string; type?: RRType } = { name }
          for (;;) {
            const res = await client.send(new ListResourceRecordSetsCommand({ HostedZoneId: zone.id, StartRecordName: start.name, StartRecordType: start.type }))
            for (const set of res.ResourceRecordSets ?? []) {
              const setName = strip(set.Name!)
              if (name && setName !== name.toLowerCase()) return out
              for (const rr of set.ResourceRecords ?? []) {
                const parsed = parseValue(set.Type!, rr.Value!)
                out.push({ id: recordId(setName, set.Type!, rr.Value!), type: set.Type!, name: setName, value: parsed.value, priority: parsed.priority, ttl: set.TTL })
              }
            }
            if (!res.IsTruncated) break
            start = { name: res.NextRecordName, type: res.NextRecordType }
          }
          return out
        } catch (error) {
          throw awsError(error, 'route53')
        }
      },
      async createRecord(zone, record: DnsRecordInput) {
        guard()
        try {
          const raw = formatValue(record.type, record.value, record.priority)
          const existing = await getSet(zone, record.name, record.type)
          const values = [...(existing?.ResourceRecords ?? []).map((r) => r.Value!), raw]
          if (record.type === 'CNAME' && existing) throw new ProviderError('route53', 'conflict', `A CNAME already exists at ${record.name}`)
          await change(zone, 'UPSERT', { Name: record.name, Type: record.type, TTL: existing?.TTL ?? record.ttl ?? 300, ResourceRecords: [...new Set(values)].map((Value) => ({ Value })) })
          return { id: recordId(record.name, record.type, raw), type: record.type, name: record.name, value: record.value, priority: record.priority, ttl: record.ttl ?? 300 }
        } catch (error) {
          throw awsError(error, 'route53')
        }
      },
      async updateRecord(zone, id, record) {
        guard()
        await provider.deleteRecord(zone, id)
        return provider.createRecord(zone, record)
      },
      async deleteRecord(zone, id) {
        guard()
        try {
          const [name, type, raw] = decodeId(id)
          const existing = await getSet(zone, name, type)
          if (!existing) return
          const remaining = (existing.ResourceRecords ?? []).filter((r) => r.Value !== raw)
          if (remaining.length === 0) await change(zone, 'DELETE', existing)
          else await change(zone, 'UPSERT', { ...existing, ResourceRecords: remaining })
        } catch (error) {
          throw awsError(error, 'route53')
        }
      },
    }
    return provider
  },
}
