import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'

export class SsrfBlockedError extends Error {
  constructor(host: string, reason: string) {
    super(`Outbound connection to "${host}" is not allowed: ${reason}`)
    this.name = 'SsrfBlockedError'
  }
}

function ipv4ToInt(ip: string): number {
  return ip.split('.').reduce((acc, part) => (acc << 8) + Number(part), 0) >>> 0
}

const V4_BLOCKS: Array<[string, number]> = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
]

/** True for loopback, private, link-local, CGNAT, multicast and reserved ranges. */
export function isPrivateAddress(ip: string): boolean {
  const version = isIP(ip)
  if (version === 4) {
    const value = ipv4ToInt(ip)
    return V4_BLOCKS.some(([base, bits]) => {
      const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0
      return (value & mask) === (ipv4ToInt(base) & mask)
    })
  }
  if (version === 6) {
    const lower = ip.toLowerCase()
    if (lower === '::' || lower === '::1') return true
    if (lower.startsWith('::ffff:')) return isPrivateAddress(lower.slice(7))
    if (/^f[cd]/.test(lower)) return true // unique local fc00::/7
    if (/^fe[89ab]/.test(lower)) return true // link-local fe80::/10
    if (lower.startsWith('ff')) return true // multicast
    return false
  }
  return true
}

export interface SsrfPolicy {
  allowPrivateNetworks: boolean
  /** Hostnames always allowed (e.g. internal Docker service names explicitly configured). */
  allowedHosts?: string[]
}

/** Resolves a hostname and rejects private targets unless the policy allows them. */
export async function assertHostAllowed(host: string, policy: SsrfPolicy): Promise<void> {
  const hostname = host.replace(/^\[|\]$/g, '').toLowerCase()
  if (policy.allowedHosts?.includes(hostname)) return
  if (hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.internal')) {
    if (!policy.allowPrivateNetworks) throw new SsrfBlockedError(host, 'local hostname')
    return
  }
  const addresses = isIP(hostname) ? [{ address: hostname }] : await lookup(hostname, { all: true, verbatim: true })
  if (addresses.length === 0) throw new SsrfBlockedError(host, 'hostname does not resolve')
  if (!policy.allowPrivateNetworks && addresses.some((a) => isPrivateAddress(a.address))) {
    throw new SsrfBlockedError(host, 'resolves to a private or reserved address')
  }
}

/** Builds a fetch wrapper that validates every URL (and refuses redirects to other hosts). */
export function createGuardedFetch(policy: SsrfPolicy, baseFetch: typeof fetch = fetch): typeof fetch {
  const guarded = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new SsrfBlockedError(url.host, 'unsupported protocol')
    await assertHostAllowed(url.hostname, policy)
    const response = await baseFetch(input, { ...init, redirect: 'manual' })
    if (response.status >= 300 && response.status < 400 && response.headers.get('location')) {
      const next = new URL(response.headers.get('location')!, url)
      return guarded(next, init)
    }
    return response
  }
  return guarded as typeof fetch
}
