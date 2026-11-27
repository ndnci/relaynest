import logger from '@adonisjs/core/services/logger'
import { ProviderRegistry, type ProviderInstanceMap } from '@relaynest/providers'
import type {
  ProviderContext,
  ProviderDefinition,
  ProviderKind,
} from '@relaynest/provider-contracts'
import type ProviderConnection from '#models/provider_connection'
import encryptor from '#services/crypto'
import { assertAllowed, guardedFetch } from '#services/ssrf'
import { ApiError } from '#services/api_error'

export const registry = new ProviderRegistry()

const HOST_FIELDS = new Set(['host', 'imapHost', 'smtpHost', 'submissionHost'])

export function secretContext(connection: Pick<ProviderConnection, 'id'>) {
  return `provider_connection:${connection.id}`
}

export function definitionFor<K extends ProviderKind>(
  kind: K,
  key: string
): ProviderDefinition<unknown, ProviderInstanceMap[K]> {
  const def = registry.get(kind, key)
  if (!def) throw new ApiError('provider_unknown', 400, { provider: key })
  return def
}

/** Validates hostnames/URLs in a configuration against the SSRF policy. */
export async function assertConfigTargetsAllowed(
  def: ProviderDefinition<unknown, unknown>,
  config: Record<string, unknown>
) {
  for (const field of def.configFields) {
    const value = config[field.key]
    if (typeof value !== 'string' || !value) continue
    if (field.type === 'url') await assertAllowed(new URL(value).hostname)
    else if (HOST_FIELDS.has(field.key)) await assertAllowed(value)
  }
}

export function providerContext(connectionId?: string): ProviderContext {
  return {
    logger: logger.child({ provider_connection_id: connectionId }),
    fetch: guardedFetch,
    assertHostAllowed: assertAllowed,
  }
}

/** Returns the full (decrypted) configuration of a connection. Server-side only. */
export function fullConfig(connection: ProviderConnection): Record<string, unknown> {
  const secrets = connection.secrets
    ? encryptor.decryptJson<Record<string, unknown>>(connection.secrets, secretContext(connection))
    : {}
  return { ...connection.config, ...secrets }
}

const cache = new Map<string, { stamp: number; instance: unknown }>()

/** Builds (and caches per update timestamp) a provider adapter instance for a connection. */
export async function instanceFor<K extends ProviderKind>(
  connection: ProviderConnection & { kind: K }
): Promise<ProviderInstanceMap[K]> {
  const stamp = connection.updatedAt?.toMillis() ?? 0
  const cached = cache.get(connection.id)
  if (cached && cached.stamp === stamp) return cached.instance as ProviderInstanceMap[K]
  const def = definitionFor(connection.kind, connection.providerKey)
  const parsed = def.configSchema.safeParse(fullConfig(connection))
  if (!parsed.success)
    throw new ApiError(
      'provider_config_invalid',
      422,
      { provider: connection.providerKey },
      parsed.error.issues
    )
  await assertConfigTargetsAllowed(def, parsed.data as Record<string, unknown>)
  const instance = def.create(parsed.data, providerContext(connection.id))
  cache.set(connection.id, { stamp, instance })
  return instance
}

export function evictInstance(connectionId: string) {
  cache.delete(connectionId)
}
