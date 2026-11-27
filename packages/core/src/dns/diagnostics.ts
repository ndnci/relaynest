import { detectProviders, type DetectedProvider } from './provider-detection.js'
import { findSpfRecords, countSpfLookups } from './spf.js'
import type { DnsLookup, MxRecord } from './resolver.js'
import { parentDomains } from './domain-name.js'

export type DiagnosticSeverity = 'info' | 'warning' | 'critical'

export interface DiagnosticFinding {
  code: string
  severity: DiagnosticSeverity
  message: string
  details?: Record<string, unknown>
}

export interface DomainDiagnostics {
  domain: string
  isSubdomain: boolean
  checkedAt: string
  nameservers: string[]
  nameserverZone: string | null
  mx: MxRecord[]
  spf: { records: string[]; lookups: number | null }
  dmarc: { record: string | null; policy: string | null }
  dkim: Array<{ selector: string; record: string }>
  detectedProviders: DetectedProvider[]
  findings: DiagnosticFinding[]
  /** True when the root MX already points at a mailbox provider. */
  hasExistingMailService: boolean
}

export const COMMON_DKIM_SELECTORS = [
  'google',
  'selector1',
  'selector2',
  'default',
  'dkim',
  'mail',
  'k1',
  'k2',
  's1',
  's2',
  'zoho',
  'zmail',
  'protonmail',
  'fm1',
  'mxvault',
  'resend',
  'pm',
  'mailo',
  'smtp',
]

function parseDmarcPolicy(record: string): string | null {
  const match = /(?:^|;)\s*p=([a-z]+)/i.exec(record)
  return match?.[1]?.toLowerCase() ?? null
}

/** Runs a full public-DNS diagnostic of a domain before Relaynest is attached to it. */
export async function diagnoseDomain(
  domain: string,
  lookup: DnsLookup,
  options: { dkimSelectors?: string[] } = {}
): Promise<DomainDiagnostics> {
  const findings: DiagnosticFinding[] = []
  const parents = parentDomains(domain)

  // Nameservers: walk up until the zone apex is found.
  let nameservers = await lookup.ns(domain)
  let nameserverZone: string | null = nameservers.length ? domain : null
  for (const parent of parents) {
    if (nameservers.length) break
    nameservers = await lookup.ns(parent)
    if (nameservers.length) nameserverZone = parent
  }
  const isSubdomain = nameserverZone !== null ? nameserverZone !== domain : parents.length > 1

  const [mx, txt, dmarcTxt] = await Promise.all([
    lookup.mx(domain),
    lookup.txt(domain),
    lookup.txt(`_dmarc.${domain}`),
  ])

  const selectors = options.dkimSelectors ?? COMMON_DKIM_SELECTORS
  const dkimResults = await Promise.all(
    selectors.map(async (selector) => {
      const name = `${selector}._domainkey.${domain}`
      const [records, cnames] = await Promise.all([lookup.txt(name), lookup.cname(name)])
      const record = records.find((r) => /v=DKIM1|k=rsa|p=/i.test(r)) ?? (cnames[0] ? `CNAME ${cnames[0]}` : undefined)
      return record ? { selector, record } : null
    })
  )
  const dkim = dkimResults.filter((r): r is { selector: string; record: string } => r !== null)

  const spfRecords = findSpfRecords(txt)
  const dmarcRecord = dmarcTxt.find((r) => /^v=DMARC1/i.test(r)) ?? null
  const detected = detectProviders(
    mx.map((m) => m.exchange),
    spfRecords[0] ?? null
  )
  const mailboxProviders = detected.filter((p) => p.hostsMailboxes && p.source === 'mx')
  const hasExistingMailService = mx.length > 0

  if (nameservers.length === 0) {
    findings.push({
      code: 'no_nameservers',
      severity: 'critical',
      message: 'No authoritative nameservers were found. The domain may not be registered or delegated.',
    })
  }

  if (mx.length > 0) {
    const providerNames = mailboxProviders.map((p) => p.name)
    findings.push({
      code: 'existing_mx',
      severity: 'critical',
      message:
        providerNames.length > 0
          ? `This domain already receives email through ${providerNames.join(', ')}. Changing its MX records would interrupt existing email reception. Use a dedicated subdomain instead.`
          : 'This domain already has MX records. Changing them would interrupt existing email reception. Use a dedicated subdomain instead.',
      details: { mx, providers: providerNames },
    })
  } else {
    findings.push({ code: 'no_mx', severity: 'info', message: 'No MX records exist; the domain does not currently receive email.' })
  }

  if (spfRecords.length > 1) {
    findings.push({
      code: 'multiple_spf',
      severity: 'critical',
      message: 'Multiple SPF records exist at the same hostname. This is invalid (RFC 7208) and causes SPF permerror; merge them into one record.',
      details: { records: spfRecords },
    })
  } else if (spfRecords.length === 1) {
    const lookups = countSpfLookups(spfRecords[0]!)
    if (lookups > 10) {
      findings.push({ code: 'spf_too_many_lookups', severity: 'warning', message: `The SPF record needs ${lookups} DNS lookups (limit 10).` })
    }
    findings.push({
      code: 'existing_spf',
      severity: 'info',
      message: 'An SPF record exists. New sending services must be merged into it, never added as a second record.',
      details: { record: spfRecords[0] },
    })
  } else {
    findings.push({ code: 'no_spf', severity: 'info', message: 'No SPF record exists yet.' })
  }

  if (!dmarcRecord) {
    findings.push({ code: 'no_dmarc', severity: 'warning', message: 'No DMARC record was found. Publish at least `v=DMARC1; p=none` to monitor authentication.' })
  } else if (parseDmarcPolicy(dmarcRecord) === 'none') {
    findings.push({ code: 'dmarc_monitoring_only', severity: 'info', message: 'DMARC is in monitoring mode (p=none).' })
  }

  if (isSubdomain && mx.length === 0) {
    findings.push({ code: 'subdomain_ready', severity: 'info', message: 'This subdomain has no mail configuration and can be dedicated to Relaynest safely.' })
  }

  return {
    domain,
    isSubdomain,
    checkedAt: new Date().toISOString(),
    nameservers,
    nameserverZone,
    mx,
    spf: { records: spfRecords, lookups: spfRecords[0] ? countSpfLookups(spfRecords[0]) : null },
    dmarc: { record: dmarcRecord, policy: dmarcRecord ? parseDmarcPolicy(dmarcRecord) : null },
    dkim,
    detectedProviders: detected,
    findings,
    hasExistingMailService,
  }
}
