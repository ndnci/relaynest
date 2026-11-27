import { DateTime } from 'luxon'
import { column } from '@adonisjs/lucid/orm'
import { AppBaseModel } from './base_model.js'

export default class MessageThread extends AppBaseModel {
  @column()
  declare workspaceId: string

  @column()
  declare subject: string

  @column()
  declare messageCount: number

  @column.dateTime()
  declare lastMessageAt: DateTime

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}
