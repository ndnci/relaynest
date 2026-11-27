import { DateTime } from 'luxon'
import { column } from '@adonisjs/lucid/orm'
import type { IncomingEventStatus } from '@relaynest/shared'
import { AppBaseModel, json } from './base_model.js'

export interface StoredEnvelope {
  externalId: string
  recipients: string[]
  sender?: string
  receivedAt: string
  fetchRef?: Record<string, unknown>
  verdicts?: Record<string, string>
}

export default class IncomingEvent extends AppBaseModel {
  @column()
  declare workspaceId: string

  @column()
  declare providerConnectionId: string | null

  @column()
  declare webhookEndpointId: string | null

  @column()
  declare source: 'webhook' | 'queue' | 'imap' | 'api'

  @column()
  declare externalId: string

  @column()
  declare status: IncomingEventStatus

  @column(json)
  declare envelope: StoredEnvelope

  @column()
  declare payloadObjectId: string | null

  @column()
  declare attempts: number

  @column()
  declare lastError: string | null

  @column()
  declare messageId: string | null

  @column(json)
  declare rejectedRecipients: Array<{ recipient: string; reason: string }>

  @column.dateTime()
  declare nextAttemptAt: DateTime | null

  @column.dateTime()
  declare processedAt: DateTime | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}
