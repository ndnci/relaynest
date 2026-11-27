import { DateTime } from 'luxon'
import { column, hasMany } from '@adonisjs/lucid/orm'
import type { HasMany } from '@adonisjs/lucid/types/relations'
import type { MessageDirection } from '@relaynest/shared'
import { AppBaseModel, json } from './base_model.js'
import MessageRecipient from './message_recipient.js'
import MessageAttachment from './message_attachment.js'

export default class Message extends AppBaseModel {
  @column()
  declare workspaceId: string

  @column()
  declare direction: MessageDirection

  /** Outbound lifecycle status, or `received` for inbound messages. */
  @column()
  declare status: string

  @column()
  declare mailboxId: string | null

  @column()
  declare identityId: string | null

  @column()
  declare threadId: string | null

  @column()
  declare messageIdHeader: string | null

  @column()
  declare inReplyTo: string | null

  @column(json)
  declare references: string[]

  @column()
  declare subject: string

  @column()
  declare fromAddress: string | null

  @column()
  declare fromName: string | null

  @column(json)
  declare replyTo: string[]

  @column()
  declare textBody: string | null

  @column()
  declare htmlBody: string | null

  @column()
  declare snippet: string

  @column(json)
  declare headers: Array<{ name: string; value: string }>

  @column()
  declare rawObjectId: string | null

  @column({ consume: (v) => Number(v) })
  declare sizeBytes: number

  @column()
  declare hasAttachments: boolean

  @column()
  declare isRead: boolean

  @column()
  declare isArchived: boolean

  @column()
  declare providerConnectionId: string | null

  @column()
  declare providerMessageId: string | null

  @column(json)
  declare error: { code?: string; message: string; retryable?: boolean } | null

  @column()
  declare retryCount: number

  @column(json)
  declare verdicts: Record<string, string>

  @column()
  declare parseTruncated: boolean

  @column()
  declare idempotencyKey: string | null

  @column()
  declare createdByTokenId: string | null

  @column()
  declare createdByUserId: string | null

  @column()
  declare smtpCredentialId: string | null

  @column.dateTime()
  declare scheduledAt: DateTime | null

  @column.dateTime()
  declare receivedAt: DateTime | null

  @column.dateTime()
  declare sentAt: DateTime | null

  @column.dateTime()
  declare deletedAt: DateTime | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  @hasMany(() => MessageRecipient)
  declare recipients: HasMany<typeof MessageRecipient>

  @hasMany(() => MessageAttachment)
  declare attachments: HasMany<typeof MessageAttachment>
}
