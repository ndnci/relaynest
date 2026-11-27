import { describe, expect, it } from 'vitest'
import { diagnoseDomain, mergeSpf, countSpfLookups, normalizeDomain, suggestSubdomains, randomSubdomainLabel, checkRequiredRecord, detectProviders } from '../src/index.js'
import { FakeDns } from './fakes.js'

describe('normalizeDomain', () => {
  it('validates syntax', () => {
    expect(normalizeDomain(' Example.COM. ')).toBe('example.com')
    expect(normalizeDomain('sub.example.co.uk')).toBe('sub.example.co.uk')
    expect(normalizeDomain('localhost')).toBeNull()
    expect(normalizeDomain('-bad.example.com')).toBeNull()
    expect(normalizeDomain('exa mple.com')).toBeNull()
    expect(normalizeDomain('1.2.3.4')).toBeNull()
  })
})

describe('mergeSpf', () => {
  it('never produces a second record and merges mechanisms before all', () => {
    const r = mergeSpf('v=spf1 include:_spf.google.com ~all', ['include:amazonses.com'])
    expect(r.record).toBe('v=spf1 include:_spf.google.com include:amazonses.com ~all')
    expect(r.changed).toBe(true)
  })
  it('is idempotent', () => {
    const r = mergeSpf('v=spf1 include:amazonses.com -all', ['include:amazonses.com'])
    expect(r.changed).toBe(false)
  })
  it('creates a record when none exists', () => {
    expect(mergeSpf(null, ['include:mailgun.org']).record).toBe('v=spf1 include:mailgun.org ~all')
  })
  it('warns when the lookup limit is exceeded', () => {
    const many = Array.from({ length: 10 }, (_, i) => `include:s${i}.example.com`).join(' ')
    const r = mergeSpf(`v=spf1 ${many} ~all`, ['include:amazonses.com'])
    expect(countSpfLookups(r.record)).toBe(11)
    expect(r.warnings.join(' ')).toMatch(/limit is 10/)
  })
})

describe('diagnoseDomain', () => {
  const dns = new FakeDns({
    ns: { 'example.com': ['ns1.dns.example'] },
    mx: { 'example.com': [{ exchange: 'aspmx.l.google.com', priority: 1 }] },
    txt: { 'example.com': ['v=spf1 include:_spf.google.com ~all', 'google-site-verification=abc'], '_dmarc.example.com': ['v=DMARC1; p=none'] },
  })

  it('detects existing MX of a mailbox provider and warns prominently', async () => {
    const report = await diagnoseDomain('example.com', dns, { dkimSelectors: [] })
    expect(report.hasExistingMailService).toBe(true)
    expect(report.detectedProviders.map((p) => p.id)).toContain('google_workspace')
    const finding = report.findings.find((f) => f.code === 'existing_mx')
    expect(finding?.severity).toBe('critical')
    expect(finding?.message).toMatch(/Google Workspace/)
    expect(report.dmarc.policy).toBe('none')
  })

  it('flags multiple SPF records', async () => {
    const bad = new FakeDns({ ns: { 'x.com': ['ns'] }, txt: { 'x.com': ['v=spf1 -all', 'v=spf1 include:a.com -all'] } })
    const report = await diagnoseDomain('x.com', bad, { dkimSelectors: [] })
    expect(report.findings.some((f) => f.code === 'multiple_spf')).toBe(true)
  })

  it('treats a clean subdomain as ready', async () => {
    const report = await diagnoseDomain('r7k4.example.com', dns, { dkimSelectors: [] })
    expect(report.isSubdomain).toBe(true)
    expect(report.findings.some((f) => f.code === 'subdomain_ready')).toBe(true)
  })
})

describe('subdomain suggestions', () => {
  it('generates neutral random labels', () => {
    for (let i = 0; i < 50; i++) {
      const label = randomSubdomainLabel()
      expect(label).toMatch(/^[a-z][a-z0-9]{3}$/)
      expect(['mail', 'jobs', 'agents', 'notifications']).not.toContain(label)
    }
  })
  it('checks existing records for each suggestion', async () => {
    const suggestions = await suggestSubdomains('example.com', new FakeDns({}), 3)
    expect(suggestions).toHaveLength(3)
    expect(suggestions.every((s) => s.available && s.fqdn.endsWith('.example.com'))).toBe(true)
    expect(new Set(suggestions.map((s) => s.label)).size).toBe(3)
  })
})

describe('checkRequiredRecord', () => {
  it('suggests a merged SPF record instead of a second one', async () => {
    const dns = new FakeDns({ txt: { 'example.com': ['v=spf1 include:_spf.google.com ~all'] } })
    const r = await checkRequiredRecord({ type: 'TXT', name: 'example.com', value: 'v=spf1 include:amazonses.com ~all', purpose: 'spf', spfMechanism: 'include:amazonses.com' }, dns)
    expect(r.status).toBe('invalid')
    expect(r.suggestedValue).toBe('v=spf1 include:_spf.google.com include:amazonses.com ~all')
  })
  it('validates CNAME and MX records', async () => {
    const dns = new FakeDns({ cname: { 'a._domainkey.x.com': ['a.dkim.amazonses.com'] }, mx: { 'x.com': [{ exchange: 'inbound-smtp.eu-west-1.amazonaws.com', priority: 10 }] } })
    expect((await checkRequiredRecord({ type: 'CNAME', name: 'a._domainkey.x.com', value: 'a.dkim.amazonses.com', purpose: 'dkim' }, dns)).status).toBe('valid')
    expect((await checkRequiredRecord({ type: 'MX', name: 'x.com', value: 'inbound-smtp.eu-west-1.amazonaws.com', priority: 10, purpose: 'mx' }, dns)).status).toBe('valid')
  })
})

describe('detectProviders', () => {
  it('recognizes Microsoft 365 and Zoho', () => {
    expect(detectProviders(['example-com.mail.protection.outlook.com'], null)[0]?.id).toBe('microsoft_365')
    expect(detectProviders(['mx.zoho.eu'], null)[0]?.id).toBe('zoho')
  })
})
