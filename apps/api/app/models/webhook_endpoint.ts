import { DateTime } from 'luxon'
import { column } from '@adonisjs/lucid/orm'
import type { EncryptedEnvelope } from '@relaynest/core'
import { AppBaseModel, json } from './base_model.js'

export default class WebhookEndpoint extends AppBaseModel {
  @column()
  declare workspaceId: string

  @column()
  declare providerConnectionId: string

  @column()
  declare purpose: 'inbound' | 'events'

  @column({ ...json, serializeAs: null })
  declare secret: EncryptedEnvelope

  /** `relaynest` when Relaynest generated the secret, `provider` when pasted from the provider. */
  @column()
  declare secretSource: 'relaynest' | 'provider'

  @column()
  declare domainId: string | null

  @column()
  declare externalRef: string | null

  @column()
  declare enabled: boolean

  @column.dateTime()
  declare lastReceivedAt: DateTime | null

  @column()
  declare failureCount: number

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}
