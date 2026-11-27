import { DateTime } from 'luxon'
import { column } from '@adonisjs/lucid/orm'
import type { SmtpCredentialStatus, SmtpCredentialType } from '@relaynest/shared'
import { AppBaseModel, json } from './base_model.js'

export default class SmtpCredential extends AppBaseModel {
  @column()
  declare workspaceId: string

  @column()
  declare identityId: string

  @column()
  declare type: SmtpCredentialType

  @column()
  declare name: string

  @column()
  declare username: string

  @column({ serializeAs: null })
  declare passwordHash: string | null

  @column()
  declare providerConnectionId: string | null

  @column()
  declare externalRef: string | null

  @column(json)
  declare allowedSenders: string[]

  @column(json)
  declare restriction: Record<string, unknown>

  @column(json)
  declare endpoint: { host?: string; port?: number; security?: string; alternatePorts?: unknown[] }

  @column()
  declare status: SmtpCredentialStatus

  @column()
  declare rateLimitPerHour: number

  @column.dateTime()
  declare lastUsedAt: DateTime | null

  @column()
  declare lastUsedIp: string | null

  @column.dateTime()
  declare rotatedAt: DateTime | null

  @column.dateTime()
  declare revokedAt: DateTime | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}
