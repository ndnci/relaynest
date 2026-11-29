import { DateTime } from 'luxon'
import db from '@adonisjs/lucid/services/db'
import AiProviderConnection from '#models/ai_provider_connection'
import encryptor from '#services/crypto'
import { assertAllowed } from '#services/ssrf'
import { ApiError } from '#services/api_error'
import {
  AI_PROVIDERS,
  aiProviderDefinition,
  listModels,
  type AiEndpoint,
  type AiModel,
} from './providers.js'

export interface AiConnectionInput {
  providerKey: string
  name: string
  apiKey?: string | null
  baseUrl?: string | null
  defaultModel?: string | null
}

const secretContext = (c: { id: string }) => `ai_provider_connection:${c.id}`

export function presentAiDefinitions() {
  return AI_PROVIDERS.map(
    ({
      key,
      displayName,
      protocol,
      defaultBaseUrl,
      baseUrlRequired,
      apiKeyRequired,
      keyUrl,
      docsUrl,
    }) => ({
      key,
      displayName,
      protocol,
      defaultBaseUrl,
      baseUrlRequired,
      apiKeyRequired,
      keyUrl,
      docsUrl,
    })
  )
}

export function presentAiConnection(c: AiProviderConnection) {
  const def = AI_PROVIDERS.find((p) => p.key === c.providerKey)
  return {
    id: c.id,
    providerKey: c.providerKey,
    providerName: def?.displayName ?? c.providerKey,
    name: c.name,
    baseUrl: c.baseUrl,
    // The key itself is never returned.
    hasApiKey: Boolean(c.secrets),
    defaultModel: c.defaultModel,
    isActive: c.isActive,
    status: c.status,
    statusMessage: c.statusMessage,
    lastCheckedAt: c.lastCheckedAt?.toISO() ?? null,
    createdAt: c.createdAt.toISO(),
  }
}

async function normalizeBaseUrl(
  raw: string | null | undefined,
  required: boolean
): Promise<string | null> {
  const value = raw?.trim() || null
  if (!value) {
    if (required) throw new ApiError('ai_base_url_required', 422)
    return null
  }
  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    throw new ApiError('ai_base_url_invalid', 422)
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')
    throw new ApiError('ai_base_url_invalid', 422)
  await assertAllowed(parsed.hostname)
  return value.replace(/\/+$/, '')
}

/** Endpoint for a draft configuration (before it is saved), e.g. to list models in the setup form. */
export async function draftEndpoint(
  input: { providerKey: string; apiKey?: string | null; baseUrl?: string | null },
  existing?: AiProviderConnection
): Promise<AiEndpoint> {
  const def = aiProviderDefinition(input.providerKey)
  const baseUrl =
    (await normalizeBaseUrl(input.baseUrl ?? existing?.baseUrl, def.baseUrlRequired)) ??
    def.defaultBaseUrl!
  const apiKey = input.apiKey?.trim() || (existing ? endpointKey(existing) : null)
  if (def.apiKeyRequired && !apiKey) throw new ApiError('ai_api_key_required', 422)
  return { def, baseUrl, apiKey }
}

function endpointKey(c: AiProviderConnection): string | null {
  return c.secrets
    ? (encryptor.decryptJson<{ apiKey?: string }>(c.secrets, secretContext(c)).apiKey ?? null)
    : null
}

export function endpointFor(c: AiProviderConnection): AiEndpoint {
  const def = aiProviderDefinition(c.providerKey)
  return { def, baseUrl: c.baseUrl ?? def.defaultBaseUrl!, apiKey: endpointKey(c) }
}

// Model lists change rarely; cache them briefly per connection to keep the UI fast.
const modelCache = new Map<string, { at: number; models: AiModel[] }>()
const MODEL_TTL_MS = 10 * 60 * 1000

export async function modelsFor(c: AiProviderConnection, refresh = false): Promise<AiModel[]> {
  const key = `${c.id}:${c.updatedAt.toMillis()}`
  const cached = modelCache.get(key)
  if (!refresh && cached && Date.now() - cached.at < MODEL_TTL_MS) return cached.models
  const models = await listModels(endpointFor(c))
  modelCache.set(key, { at: Date.now(), models })
  return models
}

export class AiConnectionsService {
  list(workspaceId: string) {
    return AiProviderConnection.query()
      .where('workspaceId', workspaceId)
      .orderBy('createdAt', 'asc')
  }

  async find(workspaceId: string, id: string) {
    const c = await AiProviderConnection.query()
      .where('workspaceId', workspaceId)
      .where('id', id)
      .first()
    if (!c) throw ApiError.notFound('ai_provider_connection')
    return c
  }

  active(workspaceId: string) {
    return AiProviderConnection.query()
      .where('workspaceId', workspaceId)
      .where('isActive', true)
      .first()
  }

  async create(workspaceId: string, input: AiConnectionInput) {
    const def = aiProviderDefinition(input.providerKey)
    const baseUrl = await normalizeBaseUrl(input.baseUrl, def.baseUrlRequired)
    const apiKey = input.apiKey?.trim() || null
    if (def.apiKeyRequired && !apiKey) throw new ApiError('ai_api_key_required', 422)
    return db.transaction(async (trx) => {
      const hasActive = await AiProviderConnection.query({ client: trx })
        .where('workspaceId', workspaceId)
        .where('isActive', true)
        .first()
      const c = new AiProviderConnection()
      c.useTransaction(trx)
      c.fill({
        workspaceId,
        providerKey: def.key,
        name: input.name,
        baseUrl,
        defaultModel: input.defaultModel ?? null,
        isActive: !hasActive,
        status: 'unknown',
      })
      // The id is needed for the encryption context, so assign it before encrypting.
      AiProviderConnection.assignUuid(c)
      c.secrets = apiKey ? encryptor.encryptJson({ apiKey }, secretContext(c)) : null
      await c.save()
      return c
    })
  }

  async update(c: AiProviderConnection, input: Partial<AiConnectionInput>) {
    const def = aiProviderDefinition(c.providerKey)
    if (input.name !== undefined) c.name = input.name
    if (input.baseUrl !== undefined)
      c.baseUrl = await normalizeBaseUrl(input.baseUrl, def.baseUrlRequired)
    if (input.defaultModel !== undefined) c.defaultModel = input.defaultModel
    // An empty key keeps the current one.
    if (input.apiKey?.trim())
      c.secrets = encryptor.encryptJson({ apiKey: input.apiKey.trim() }, secretContext(c))
    if (input.apiKey !== undefined || input.baseUrl !== undefined) {
      c.status = 'unknown'
      c.statusMessage = null
    }
    await c.save()
    return c
  }

  async activate(c: AiProviderConnection) {
    await db.transaction(async (trx) => {
      await AiProviderConnection.query({ client: trx })
        .where('workspaceId', c.workspaceId)
        .where('isActive', true)
        .update({ isActive: false })
      c.useTransaction(trx)
      c.isActive = true
      await c.save()
    })
    return c
  }

  /** Lists models as a live check of the key and endpoint, and records the result. */
  async test(c: AiProviderConnection) {
    try {
      const models = await modelsFor(c, true)
      c.status = 'healthy'
      c.statusMessage = null
      c.lastCheckedAt = DateTime.now()
      await c.save()
      return { ok: true, models: models.length }
    } catch (error) {
      c.status = 'failing'
      c.statusMessage =
        error instanceof ApiError
          ? String(error.params.message ?? error.code)
          : error instanceof Error
            ? error.message
            : String(error)
      c.lastCheckedAt = DateTime.now()
      await c.save()
      return { ok: false, message: c.statusMessage }
    }
  }

  /** What the assistant bubble should show: ready, or which setup step is missing. */
  async status(workspaceId: string) {
    const rows = await this.list(workspaceId)
    const active = rows.find((r) => r.isActive) ?? null
    let state: 'ready' | 'no_provider' | 'no_active' | 'check_failed' | 'no_model'
    if (rows.length === 0) state = 'no_provider'
    else if (!active) state = 'no_active'
    else if (active.status === 'failing') state = 'check_failed'
    else if (!active.defaultModel) state = 'no_model'
    else state = 'ready'
    return {
      state,
      provider: active
        ? {
            id: active.id,
            name: active.name,
            providerKey: active.providerKey,
            model: active.defaultModel,
            statusMessage: active.statusMessage,
          }
        : null,
    }
  }
}

export default new AiConnectionsService()
