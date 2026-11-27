import { DateTime } from 'luxon'
import { column } from '@adonisjs/lucid/orm'
import { AppBaseModel, json } from './base_model.js'

export default class ProviderEvent extends AppBaseModel {
  @column()
  declare workspaceId: string

  @column()
  declare providerConnectionId: string

  @column()
  declare externalEventId: string

  @column()
  declare type: string

  @column()
  declare providerMessageId: string

  @column()
  declare messageId: string | null

  @column()
  declare recipient: string | null

  @column()
  declare bounceType: string | null

  @column()
  declare description: string | null

  @column(json)
  declare payload: unknown

  @column()
  declare applied: boolean

  @column.dateTime()
  declare occurredAt: DateTime

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime
}
