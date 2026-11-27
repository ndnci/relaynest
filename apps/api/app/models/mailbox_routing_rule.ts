import { DateTime } from 'luxon'
import { column } from '@adonisjs/lucid/orm'
import type { RoutingRuleMatchType } from '@relaynest/shared'
import { AppBaseModel } from './base_model.js'

export default class MailboxRoutingRule extends AppBaseModel {
  @column()
  declare workspaceId: string

  @column()
  declare domainId: string | null

  @column()
  declare matchType: RoutingRuleMatchType

  @column()
  declare pattern: string

  @column()
  declare mailboxId: string

  @column()
  declare priority: number

  @column()
  declare enabled: boolean

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}
