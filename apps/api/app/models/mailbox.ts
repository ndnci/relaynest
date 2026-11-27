import { DateTime } from 'luxon'
import { column } from '@adonisjs/lucid/orm'
import type { MailboxBackend } from '@relaynest/shared'
import { AppBaseModel, json } from './base_model.js'

export default class Mailbox extends AppBaseModel {
  @column()
  declare workspaceId: string

  @column()
  declare name: string

  @column()
  declare description: string | null

  @column()
  declare backend: MailboxBackend

  @column()
  declare mailboxProviderId: string | null

  @column()
  declare externalId: string | null

  @column()
  declare externalAddress: string | null

  @column(json)
  declare syncState: {
    lastUid?: string
    lastSyncAt?: string
    lastError?: string | null
    folder?: string
  }

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}
