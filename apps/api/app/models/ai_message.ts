import { DateTime } from 'luxon'
import { column } from '@adonisjs/lucid/orm'
import { AppBaseModel, json } from './base_model.js'
import type { PendingToolCall } from './ai_conversation.js'

export default class AiMessage extends AppBaseModel {
  @column()
  declare conversationId: string

  @column()
  declare role: 'user' | 'assistant' | 'tool'

  @column()
  declare content: string

  @column(json)
  declare toolCalls: PendingToolCall[] | null

  @column()
  declare toolCallId: string | null

  @column()
  declare toolName: string | null

  @column()
  declare isError: boolean

  @column(json)
  declare usage: { inputTokens?: number; outputTokens?: number } | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime
}
