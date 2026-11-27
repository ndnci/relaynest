import { DateTime } from 'luxon'
import { column } from '@adonisjs/lucid/orm'
import type { EncryptedEnvelope } from '@relaynest/core'
import type { ProviderKind, ProviderStatus } from '@relaynest/shared'
import { AppBaseModel, json } from './base_model.js'

export default class ProviderConnection extends AppBaseModel {
  @column()
  declare workspaceId: string

  @column()
  declare kind: ProviderKind

  @column()
  declare providerKey: string

  @column()
  declare name: string

  /** Non-secret configuration values. */
  @column(json)
  declare config: Record<string, unknown>

  /** Encrypted secret fields; never serialized. */
  @column({ ...json, serializeAs: null })
  declare secrets: EncryptedEnvelope | null

  @column()
  declare status: ProviderStatus

  @column()
  declare healthMessage: string | null

  @column()
  declare healthLatencyMs: number | null

  @column.dateTime()
  declare lastCheckedAt: DateTime | null

  @column(json)
  declare capabilities: Record<string, unknown>

  /** Infrastructure resources created or reused for this connection (e.g. AWS ARNs). */
  @column(json)
  declare resources: Record<string, unknown>

  @column()
  declare isDefault: boolean

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}
