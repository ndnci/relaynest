import { Resolver } from 'node:dns/promises'

export interface MxRecord {
  exchange: string
  priority: number
}

/** Minimal DNS lookup interface so diagnostics can be unit-tested with fakes. */
export interface DnsLookup {
  mx(name: string): Promise<MxRecord[]>
  txt(name: string): Promise<string[]>
  ns(name: string): Promise<string[]>
  cname(name: string): Promise<string[]>
  a(name: string): Promise<string[]>
  /** Resolves any record type, returning true when the name exists. */
  exists(name: string): Promise<boolean>
}

const NOT_FOUND = new Set(['ENODATA', 'ENOTFOUND', 'ENONAME', 'NXDOMAIN', 'ESERVFAIL'])

async function orEmpty<T>(promise: Promise<T[]>): Promise<T[]> {
  try {
    return await promise
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code && NOT_FOUND.has(code)) return []
    throw error
  }
}

/**
 * Public DNS resolver. Uses explicit public resolvers by default so results do
 * not depend on the host's (possibly split-horizon) configuration.
 */
export class PublicDnsLookup implements DnsLookup {
  readonly #resolver: Resolver

  constructor(servers: string[] = ['1.1.1.1', '8.8.8.8'], timeoutMs = 4000) {
    this.#resolver = new Resolver({ timeout: timeoutMs, tries: 2 })
    if (servers.length > 0) this.#resolver.setServers(servers)
  }

  async mx(name: string) {
    const records = await orEmpty(this.#resolver.resolveMx(name))
    return records
      .map((r) => ({ exchange: r.exchange.replace(/\.$/, '').toLowerCase(), priority: r.priority }))
      .sort((a, b) => a.priority - b.priority)
  }

  async txt(name: string) {
    const records = await orEmpty(this.#resolver.resolveTxt(name))
    return records.map((chunks) => chunks.join(''))
  }

  async ns(name: string) {
    const records = await orEmpty(this.#resolver.resolveNs(name))
    return records.map((r) => r.replace(/\.$/, '').toLowerCase())
  }

  async cname(name: string) {
    const records = await orEmpty(this.#resolver.resolveCname(name))
    return records.map((r) => r.replace(/\.$/, '').toLowerCase())
  }

  async a(name: string) {
    return orEmpty(this.#resolver.resolve4(name))
  }

  async exists(name: string) {
    const [a, mx, txt, cname] = await Promise.all([
      this.a(name),
      this.mx(name),
      this.txt(name),
      this.cname(name),
    ])
    return a.length + mx.length + txt.length + cname.length > 0
  }
}
