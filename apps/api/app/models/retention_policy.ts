import { DateTime } from 'luxon'
import { column } from '@adonisjs/lucid/orm'
import { AppBaseModel } from './base_model.js'

export default class RetentionPolicy extends AppBaseModel {
  @column()
  declare workspaceId: string

  @column()
  declare name: string

  @column()
  declare mailboxId: string | null

  @column()
  declare deleteMessagesAfterDays: number | null

  @column()
  declare deleteAttachmentsAfterDays: number | null

  @column()
  declare includeOutbound: boolean

  @column()
  declare enabled: boolean

  @column.dateTime()
  declare lastRunAt: DateTime | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}
