import { randomInt } from 'node:crypto'
import type { DnsLookup } from './resolver.js'

const LETTERS = 'abcdefghijkmnpqrstuvwxyz'
const ALNUM = 'abcdefghijkmnpqrstuvwxyz23456789'

/**
 * Generates a neutral random label such as `r7k4`: a letter followed by three
 * alphanumerics, avoiding look-alike characters (l, o, 0, 1).
 */
export function randomSubdomainLabel(length = 4): string {
  let label = LETTERS[randomInt(LETTERS.length)]!
  for (let i = 1; i < length; i++) label += ALNUM[randomInt(ALNUM.length)]
  return label
}

export interface SubdomainSuggestion {
  fqdn: string
  label: string
  available: boolean
  existingRecords: string[]
}

/**
 * Suggests random subdomains of `domain` and checks each one for existing DNS
 * records so that recommendations never collide with live configuration.
 */
export async function suggestSubdomains(
  domain: string,
  lookup: DnsLookup,
  count = 3
): Promise<SubdomainSuggestion[]> {
  const suggestions: SubdomainSuggestion[] = []
  const tried = new Set<string>()
  let attempts = 0
  while (suggestions.length < count && attempts < count * 5) {
    attempts++
    const label = randomSubdomainLabel()
    if (tried.has(label)) continue
    tried.add(label)
    const fqdn = `${label}.${domain}`
    const [mx, txt, cname, a] = await Promise.all([
      lookup.mx(fqdn),
      lookup.txt(fqdn),
      lookup.cname(fqdn),
      lookup.a(fqdn),
    ])
    const existing = [
      ...mx.map((r) => `MX ${r.priority} ${r.exchange}`),
      ...txt.map((t) => `TXT ${t}`),
      ...cname.map((c) => `CNAME ${c}`),
      ...a.map((ip) => `A ${ip}`),
    ]
    // A wildcard record makes every label resolve; report it rather than hiding it.
    suggestions.push({ fqdn, label, available: existing.length === 0, existingRecords: existing })
  }
  return suggestions
}
