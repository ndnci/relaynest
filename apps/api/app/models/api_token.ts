import { DateTime } from 'luxon'
import { column } from '@adonisjs/lucid/orm'
import type { Scope } from '@relaynest/shared'
import { AppBaseModel, json } from './base_model.js'

/** Scoped API / MCP token. Only the SHA-256 hash of the token is stored. */
export default class ApiToken extends AppBaseModel {
  @column()
  declare workspaceId: string

  @column()
  declare createdByUserId: string | null

  @column()
  declare name: string

  @column()
  /** `ai` tokens are short-lived, created by the in-app assistant for one turn. */
  declare kind: 'mcp' | 'api' | 'ai'

  @column()
  declare publicId: string

  @column({ serializeAs: null })
  declare tokenHash: string

  @column(json)
  declare scopes: Scope[]

  @column(json)
  declare identityIds: string[] | null

  @column(json)
  declare mailboxIds: string[] | null

  @column.dateTime()
  declare expiresAt: DateTime | null

  @column.dateTime()
  declare revokedAt: DateTime | null

  @column.dateTime()
  declare lastUsedAt: DateTime | null

  @column()
  declare lastUsedIp: string | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  get isActive() {
    return !this.revokedAt && (!this.expiresAt || this.expiresAt > DateTime.now())
  }
}
