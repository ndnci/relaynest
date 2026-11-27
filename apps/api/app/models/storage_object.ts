import { DateTime } from 'luxon'
import { column } from '@adonisjs/lucid/orm'
import { AppBaseModel } from './base_model.js'

export type StorageObjectKind = 'raw_message' | 'attachment' | 'incoming_payload'

export default class StorageObject extends AppBaseModel {
  @column()
  declare workspaceId: string

  @column()
  declare providerConnectionId: string | null

  @column()
  declare backendKey: string

  @column()
  declare objectKey: string

  @column()
  declare kind: StorageObjectKind

  @column({ consume: (v) => Number(v) })
  declare sizeBytes: number

  @column({ columnName: 'sha256' })
  declare sha256: string

  @column()
  declare contentType: string | null

  @column.dateTime()
  declare deletedAt: DateTime | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime
}
