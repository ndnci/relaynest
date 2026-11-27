import type { RequiredDnsRecord } from '@relaynest/provider-contracts'
import type { DnsLookup } from './resolver.js'
import { findSpfRecords, mergeSpf, parseSpf } from './spf.js'

export interface RecordCheckResult {
  status: 'valid' | 'pending' | 'invalid' | 'conflict'
  observed: string[]
  message?: string
  /** For SPF: the single merged record the user should publish. */
  suggestedValue?: string
}

const clean = (v: string) => v.trim().replace(/\.$/, '').replace(/^"|"$/g, '').toLowerCase()

/** Checks whether a required record is published correctly in public DNS. */
export async function checkRequiredRecord(record: RequiredDnsRecord, lookup: DnsLookup): Promise<RecordCheckResult> {
  if (record.type === 'MX') {
    const mx = await lookup.mx(record.name)
    const observed = mx.map((m) => `${m.priority} ${m.exchange}`)
    const match = mx.some((m) => m.exchange === clean(record.value))
    if (match) return { status: 'valid', observed }
    return { status: mx.length ? 'conflict' : 'pending', observed, message: mx.length ? 'Other MX records are published for this name.' : undefined }
  }
  if (record.type === 'CNAME') {
    const cnames = await lookup.cname(record.name)
    const match = cnames.some((c) => c === clean(record.value))
    return { status: match ? 'valid' : cnames.length ? 'invalid' : 'pending', observed: cnames }
  }
  const txt = await lookup.txt(record.name)
  if (record.purpose === 'spf' || record.purpose === 'mail_from_spf') {
    const spf = findSpfRecords(txt)
    if (spf.length > 1) return { status: 'conflict', observed: spf, message: 'Multiple SPF records are published; merge them into one.' }
    const mechanism = record.spfMechanism ?? parseSpf(record.value).mechanisms[0]
    const current = spf[0] ?? null
    const merged = mergeSpf(current, mechanism ? [mechanism] : [])
    if (current && !merged.changed) return { status: 'valid', observed: spf }
    return { status: current ? 'invalid' : 'pending', observed: spf, suggestedValue: merged.record, message: current ? 'The SPF record must include the provider mechanism.' : undefined }
  }
  const expected = clean(record.value)
  const match = txt.some((t) => clean(t) === expected || (record.purpose === 'dmarc' && /^v=dmarc1/i.test(t)))
  return { status: match ? 'valid' : txt.length && record.purpose === 'dkim' ? 'invalid' : 'pending', observed: txt }
}
