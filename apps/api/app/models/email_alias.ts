import { DateTime } from 'luxon'
import { column, scope } from '@adonisjs/lucid/orm'
import { AppBaseModel, json } from './base_model.js'

export default class EmailAlias extends AppBaseModel {
  /** Aliases that have no expiry, or whose expiry is still ahead. */
  static notExpired = scope((query) => {
    query.where((q) =>
      q.whereNull('expires_at').orWhere('expires_at', '>', DateTime.now().toSQL()!)
    )
  })

  @column()
  declare workspaceId: string

  @column()
  declare domainId: string

  @column()
  declare address: string

  @column()
  declare identityId: string | null

  @column()
  declare mailboxId: string | null

  @column(json)
  declare forwardTo: string[]

  @column()
  declare enabled: boolean

  /** A temporary address: it receives nothing from this instant on, and is then removed. */
  @column.dateTime()
  declare expiresAt: DateTime | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}
