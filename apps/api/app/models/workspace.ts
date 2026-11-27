import { DateTime } from 'luxon'
import { column } from '@adonisjs/lucid/orm'
import { AppBaseModel, json } from './base_model.js'

export interface WorkspaceSettings {
  defaultStorageConnectionId?: string | null
  smtpGatewayHost?: string | null
  smtpGatewayPort?: number | null
  maxMessageBytes?: number | null
  allowRemoteImagesByDefault?: boolean
}

export default class Workspace extends AppBaseModel {
  @column()
  declare name: string

  @column()
  declare slug: string

  @column(json)
  declare settings: WorkspaceSettings

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}
