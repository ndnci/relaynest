const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/

/** Validates and normalizes a domain name (IDN must already be punycode-encoded). */
export function normalizeDomain(input: string): string | null {
  const domain = input.trim().toLowerCase().replace(/\.$/, '')
  if (domain.length < 3 || domain.length > 253) return null
  const labels = domain.split('.')
  if (labels.length < 2) return null
  if (!labels.every((label) => LABEL.test(label))) return null
  if (/^[0-9]+$/.test(labels[labels.length - 1]!)) return null
  return domain
}

/** Returns parent domains from most to least specific, excluding the TLD. */
export function parentDomains(domain: string): string[] {
  const labels = domain.split('.')
  const out: string[] = []
  for (let i = 1; i < labels.length - 1; i++) out.push(labels.slice(i).join('.'))
  return out
}

/** Makes a record name relative to a zone (e.g. `_dmarc.x.example.com` in `example.com` → `_dmarc.x`). */
export function relativeName(fqdn: string, zone: string): string {
  if (fqdn === zone) return '@'
  if (fqdn.endsWith(`.${zone}`)) return fqdn.slice(0, -(zone.length + 1))
  return fqdn
}
