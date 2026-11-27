import type { DnsZone } from '@relaynest/provider-contracts'

/** Picks the most specific zone that contains `domain`. */
export function bestZone(zones: DnsZone[], domain: string): DnsZone | null {
  const d = domain.toLowerCase()
  return zones
    .filter((z) => d === z.name || d.endsWith(`.${z.name}`))
    .sort((a, b) => b.name.length - a.name.length)[0] ?? null
}

export function readOnlyError(provider: string) {
  return new Error(`DNS connection "${provider}" is read-only`)
}
