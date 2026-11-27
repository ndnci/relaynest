import { DateTime } from 'luxon'
import { column } from '@adonisjs/lucid/orm'
import { AppBaseModel, json } from './base_model.js'

export default class EmailAlias extends AppBaseModel {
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

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}
