import type { HealthCheckResult } from './common.js'

export interface DnsZone {
  id: string
  name: string
}

export interface DnsRecord {
  id: string
  type: string
  /** Fully qualified record name without trailing dot. */
  name: string
  value: string
  ttl?: number
  priority?: number
}

export interface DnsRecordInput {
  type: 'TXT' | 'CNAME' | 'MX' | 'A' | 'AAAA'
  name: string
  value: string
  ttl?: number
  priority?: number
}

export interface DnsProviderCapabilities {
  canListZones: boolean
  canReadRecords: boolean
  canWriteRecords: boolean
}

/** DNS hosting provider. Writes are only performed after explicit user confirmation. */
export interface DnsProvider {
  readonly key: string
  readonly capabilities: DnsProviderCapabilities
  readonly readOnly: boolean
  healthCheck(): Promise<HealthCheckResult>
  listZones(): Promise<DnsZone[]>
  /** Finds the zone that is authoritative for a domain or subdomain. */
  findZone(domain: string): Promise<DnsZone | null>
  listRecords(zone: DnsZone, name?: string): Promise<DnsRecord[]>
  createRecord(zone: DnsZone, record: DnsRecordInput): Promise<DnsRecord>
  updateRecord(zone: DnsZone, recordId: string, record: DnsRecordInput): Promise<DnsRecord>
  deleteRecord(zone: DnsZone, recordId: string): Promise<void>
}
