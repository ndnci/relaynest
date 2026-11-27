import env from '#start/env'
import { PublicDnsLookup } from '@relaynest/core'

const servers = (env.get('DNS_RESOLVERS') ?? '1.1.1.1,8.8.8.8')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)

/** Shared public resolver for diagnostics and record verification. */
export const dnsLookup = new PublicDnsLookup(servers)
