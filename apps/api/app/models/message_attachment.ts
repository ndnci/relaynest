import { DateTime } from 'luxon'
import { column } from '@adonisjs/lucid/orm'
import { AppBaseModel } from './base_model.js'

export default class MessageAttachment extends AppBaseModel {
  @column()
  declare workspaceId: string

  @column()
  declare messageId: string

  @column()
  declare filename: string

  @column()
  declare contentType: string

  @column({ consume: (v) => Number(v) })
  declare sizeBytes: number

  @column({ columnName: 'sha256' })
  declare sha256: string

  @column()
  declare contentId: string | null

  @column()
  declare inline: boolean

  @column()
  declare storageObjectId: string | null

  @column.dateTime()
  declare deletedAt: DateTime | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime
}
