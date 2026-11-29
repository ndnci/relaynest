import { DateTime } from 'luxon'
import { column, hasMany } from '@adonisjs/lucid/orm'
import type { HasMany } from '@adonisjs/lucid/types/relations'
import { AppBaseModel, json } from './base_model.js'
import AiMessage from './ai_message.js'

export interface PendingToolCall {
  id: string
  name: string
  args: Record<string, unknown>
}

/** A conversation between one member and the assistant, private to that member. */
export default class AiConversation extends AppBaseModel {
  @column()
  declare workspaceId: string

  @column()
  declare userId: string

  @column()
  declare title: string

  @column()
  declare providerConnectionId: string | null

  @column()
  declare model: string | null

  /** Tool calls awaiting the user's approval. */
  @column(json)
  declare pending: { toolCalls: PendingToolCall[] } | null

  @hasMany(() => AiMessage, { foreignKey: 'conversationId' })
  declare messages: HasMany<typeof AiMessage>

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}
