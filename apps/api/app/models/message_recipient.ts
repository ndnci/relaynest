import { DateTime } from 'luxon'
import { column } from '@adonisjs/lucid/orm'
import { AppBaseModel } from './base_model.js'

export default class MessageRecipient extends AppBaseModel {
  @column()
  declare messageId: string

  @column()
  declare kind: 'to' | 'cc' | 'bcc' | 'envelope'

  @column()
  declare address: string

  @column()
  declare name: string | null

  @column()
  declare deliveryStatus: string | null

  @column()
  declare deliveryDetail: string | null

  @column.dateTime()
  declare updatedAt: DateTime | null
}
