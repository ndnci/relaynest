import { DateTime } from 'luxon'
import db from '@adonisjs/lucid/services/db'
import type { ProviderKind } from '@relaynest/shared'
import type { ConfigField, EmailProvider, ProviderDefinition } from '@relaynest/provider-contracts'
import ProviderConnection from '#models/provider_connection'
import Domain from '#models/domain'
import encryptor from '#services/crypto'
import {
  assertConfigTargetsAllowed,
  definitionFor,
  evictInstance,
  fullConfig,
  instanceFor,
  providerContext,
  registry,
  secretContext,
} from '#services/provider_factory'
import { ApiError } from '#services/api_error'

export interface ConnectionInput {
  kind: ProviderKind
  providerKey: string
  name: string
  config: Record<string, unknown>
  isDefault?: boolean
}

/** Splits configuration into non-secret values and secrets (encrypted separately). */
function split(def: ProviderDefinition<unknown, unknown>, config: Record<string, unknown>) {
  const plain: Record<string, unknown> = {}
  const secrets: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(config)) {
    if (def.secretFields.includes(key)) {
      if (value !== undefined && value !== null && value !== '') secrets[key] = value
    } else plain[key] = value
  }
  return { plain, secrets }
}

export function presentDefinition(def: ProviderDefinition<unknown, unknown>) {
  return {
    key: def.key,
    kind: def.kind,
    displayName: def.displayName,
    maturity: def.maturity,
    docsUrl: def.docsUrl,
    description: def.description,
    limitations: def.limitations,
    configFields: def.configFields satisfies ConfigField[],
    secretFields: def.secretFields,
  }
}

export function presentConnection(c: ProviderConnection) {
  const def = registry.get(c.kind, c.providerKey)
  const secretKeys = def?.secretFields ?? []
  const configuredSecrets = c.secrets
    ? Object.keys(encryptor.decryptJson<Record<string, unknown>>(c.secrets, secretContext(c)))
    : []
  return {
    id: c.id,
    kind: c.kind,
    providerKey: c.providerKey,
    providerName: def?.displayName ?? c.providerKey,
    maturity: def?.maturity ?? 'stable',
    name: c.name,
    config: c.config,
    // Secrets are never returned; only which ones are set.
    secrets: Object.fromEntries(secretKeys.map((k) => [k, configuredSecrets.includes(k)])),
    status: c.status,
    healthMessage: c.healthMessage,
    healthLatencyMs: c.healthLatencyMs,
    lastCheckedAt: c.lastCheckedAt?.toISO() ?? null,
    capabilities: c.capabilities,
    resources: c.resources,
    isDefault: c.isDefault,
    limitations: def?.limitations ?? [],
    createdAt: c.createdAt.toISO(),
  }
}

export class ProvidersService {
  definitions(kind?: ProviderKind) {
    return registry
      .list(kind)
      .map((d) => presentDefinition(d as ProviderDefinition<unknown, unknown>))
  }

  async validate(def: ProviderDefinition<unknown, unknown>, config: Record<string, unknown>) {
    const parsed = def.configSchema.safeParse(config)
    if (!parsed.success)
      throw new ApiError(
        'provider_config_invalid',
        422,
        { provider: def.key },
        parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }))
      )
    await assertConfigTargetsAllowed(def, parsed.data as Record<string, unknown>).catch(
      (error: Error) => {
        throw new ApiError('provider_target_blocked', 422, { reason: error.message })
      }
    )
    return parsed.data as Record<string, unknown>
  }

  async create(workspaceId: string, input: ConnectionInput) {
    const def = definitionFor(input.kind, input.providerKey) as ProviderDefinition<unknown, unknown>
    const config = await this.validate(def, input.config)
    const { plain, secrets } = split(def, config)
    return db.transaction(async (trx) => {
      if (input.isDefault)
        await ProviderConnection.query({ client: trx })
          .where({ workspaceId, kind: input.kind })
          .update({ isDefault: false })
      const connection = new ProviderConnection()
      connection.useTransaction(trx)
      connection.id = crypto.randomUUID()
      connection.merge({
        workspaceId,
        kind: input.kind,
        providerKey: input.providerKey,
        name: input.name,
        config: plain,
        status: 'unknown',
        capabilities: {},
        resources: {},
        isDefault: Boolean(input.isDefault),
      })
      connection.secrets = Object.keys(secrets).length
        ? encryptor.encryptJson(secrets, secretContext(connection))
        : null
      await connection.save()
      return connection
    })
  }

  /** Updates a connection. Omitted or empty secret fields keep their current value. */
  async update(
    connection: ProviderConnection,
    input: { name?: string; config?: Record<string, unknown>; isDefault?: boolean }
  ) {
    const def = definitionFor(connection.kind, connection.providerKey) as ProviderDefinition<
      unknown,
      unknown
    >
    if (input.config) {
      const current = fullConfig(connection)
      const merged = { ...current }
      for (const [k, v] of Object.entries(input.config)) {
        if (def.secretFields.includes(k) && (v === undefined || v === null || v === '')) continue
        merged[k] = v
      }
      const config = await this.validate(def, merged)
      const { plain, secrets } = split(def, config)
      connection.config = plain
      connection.secrets = Object.keys(secrets).length
        ? encryptor.encryptJson(secrets, secretContext(connection))
        : null
      connection.status = 'unknown'
    }
    if (input.name) connection.name = input.name
    await db.transaction(async (trx) => {
      if (input.isDefault)
        await ProviderConnection.query({ client: trx })
          .where({ workspaceId: connection.workspaceId, kind: connection.kind })
          .whereNot('id', connection.id)
          .update({ isDefault: false })
      if (input.isDefault !== undefined) connection.isDefault = input.isDefault
      connection.useTransaction(trx)
      await connection.save()
    })
    evictInstance(connection.id)
    return connection
  }

  /** Tests a configuration before saving it (no persistence). */
  async testDraft(kind: ProviderKind, providerKey: string, config: Record<string, unknown>) {
    const def = definitionFor(kind, providerKey) as ProviderDefinition<
      unknown,
      { healthCheck(): Promise<{ ok: boolean; latencyMs: number; message?: string }> }
    >
    const parsed = await this.validate(def as ProviderDefinition<unknown, unknown>, config)
    const instance = def.create(parsed, providerContext())
    return instance.healthCheck()
  }

  /** Runs the health check and stores status, latency and capabilities. */
  async test(connection: ProviderConnection) {
    let result: { ok: boolean; latencyMs: number; message?: string }
    let capabilities: Record<string, unknown> = connection.capabilities
    try {
      const instance = (await instanceFor(connection)) as {
        healthCheck(): Promise<{ ok: boolean; latencyMs: number; message?: string }>
        capabilities?: Record<string, unknown>
      }
      result = await instance.healthCheck()
      capabilities = (instance.capabilities as Record<string, unknown>) ?? {}
    } catch (error) {
      result = { ok: false, latencyMs: 0, message: (error as Error).message }
    }
    connection.merge({
      status: result.ok ? 'healthy' : 'failing',
      healthMessage: result.message ?? null,
      healthLatencyMs: result.latencyMs,
      lastCheckedAt: DateTime.now(),
      capabilities,
    })
    await connection.save()
    return result
  }

  /** Stores the capabilities the adapter declares for this configuration (no network calls). */
  async refreshCapabilities(connection: ProviderConnection) {
    try {
      const instance = (await instanceFor(connection)) as { capabilities?: Record<string, unknown> }
      connection.capabilities = instance.capabilities ?? {}
      await connection.save()
    } catch {
      // Invalid configurations surface on the next health check.
    }
    return connection
  }

  async remove(connection: ProviderConnection) {
    const inUse = await Domain.query()
      .where((q) =>
        q
          .where('emailProviderId', connection.id)
          .orWhere('receivingProviderId', connection.id)
          .orWhere('dnsProviderId', connection.id)
      )
      .first()
    if (inUse) throw new ApiError('provider_in_use', 409, { domain: inUse.name })
    // Remote resources (AWS, DNS records...) are intentionally left untouched.
    await connection.delete()
    evictInstance(connection.id)
  }

  async emailInstance(connection: ProviderConnection): Promise<EmailProvider> {
    if (connection.kind !== 'email') throw new ApiError('provider_wrong_kind', 422)
    return instanceFor(connection as ProviderConnection & { kind: 'email' })
  }
}

export default new ProvidersService()
