import { DateTime } from 'luxon'
import { column } from '@adonisjs/lucid/orm'
import { AppBaseModel } from './base_model.js'

export default class DeliveryAttempt extends AppBaseModel {
  @column()
  declare messageId: string

  @column()
  declare providerConnectionId: string | null

  @column()
  declare smtpCredentialId: string | null

  @column()
  declare attempt: number

  @column()
  declare outcome: 'accepted' | 'retrying' | 'failed'

  @column()
  declare providerMessageId: string | null

  @column()
  declare errorCode: string | null

  @column()
  declare errorMessage: string | null

  @column()
  declare durationMs: number | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime
}
