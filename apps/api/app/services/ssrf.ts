import env from '#start/env'
import { assertHostAllowed, createGuardedFetch, type SsrfPolicy } from '@relaynest/core'

export const ssrfPolicy: SsrfPolicy = {
  allowPrivateNetworks: env.get('ALLOW_PRIVATE_NETWORK_TARGETS', false),
  allowedHosts: (env.get('SSRF_ALLOWED_HOSTS') ?? '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean),
}

export const guardedFetch = createGuardedFetch(ssrfPolicy)
export const assertAllowed = (host: string) => assertHostAllowed(host, ssrfPolicy)
