import { DateTime } from 'luxon'
import { column } from '@adonisjs/lucid/orm'
import type { EncryptedEnvelope } from '@relaynest/core'
import { AppBaseModel, json } from './base_model.js'

/** Credentials of an AI model provider used by the in-app assistant. */
export default class AiProviderConnection extends AppBaseModel {
  @column()
  declare workspaceId: string

  @column()
  declare providerKey: string

  @column()
  declare name: string

  @column()
  declare baseUrl: string | null

  /** Encrypted `{ apiKey }`; never serialized. */
  @column({ ...json, serializeAs: null })
  declare secrets: EncryptedEnvelope | null

  @column()
  declare defaultModel: string | null

  @column()
  declare isActive: boolean

  @column()
  declare status: 'unknown' | 'healthy' | 'failing'

  @column()
  declare statusMessage: string | null

  @column.dateTime()
  declare lastCheckedAt: DateTime | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}
