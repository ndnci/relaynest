import type { DnsLookup, MxRecord } from '../src/index.js'

export class FakeDns implements DnsLookup {
  constructor(private readonly zone: { mx?: Record<string, MxRecord[]>; txt?: Record<string, string[]>; ns?: Record<string, string[]>; cname?: Record<string, string[]>; a?: Record<string, string[]> }) {}
  async mx(n: string) { return this.zone.mx?.[n] ?? [] }
  async txt(n: string) { return this.zone.txt?.[n] ?? [] }
  async ns(n: string) { return this.zone.ns?.[n] ?? [] }
  async cname(n: string) { return this.zone.cname?.[n] ?? [] }
  async a(n: string) { return this.zone.a?.[n] ?? [] }
  async exists(n: string) { return Boolean(this.zone.mx?.[n] || this.zone.txt?.[n] || this.zone.a?.[n] || this.zone.cname?.[n]) }
}
