import { DateTime } from 'luxon'
import type { ModelQueryBuilderContract } from '@adonisjs/lucid/types/model'
import { PermissionEvaluator, sanitizeEmailHtml, type Principal } from '@relaynest/core'
import Message from '#models/message'
import MessageAttachment from '#models/message_attachment'
import type MessageRecipient from '#models/message_recipient'
import StorageObject from '#models/storage_object'
import storage from '#services/storage_service'
import { ApiError } from '#services/api_error'

export interface MessageFilters {
  mailboxId?: string
  identityId?: string
  direction?: 'inbound' | 'outbound'
  status?: string
  q?: string
  from?: string
  dateFrom?: string
  dateTo?: string
  unread?: boolean
  archived?: boolean
  threadId?: string
  page?: number
  perPage?: number
}

/** Restricts a query to what the principal may read (identity/mailbox scoped tokens). */
export function scopeToPrincipal(
  query: ModelQueryBuilderContract<typeof Message>,
  principal: Principal
) {
  query.where('messages.workspace_id', principal.workspaceId).whereNull('messages.deleted_at')
  if (principal.identityIds === null && principal.mailboxIds === null) return query
  const mailboxIds = [...(principal.mailboxIds ?? [])]
  const identityIds = [...(principal.identityIds ?? [])]
  return query.where((q) => {
    q.whereIn(
      'messages.mailbox_id',
      mailboxIds.length ? mailboxIds : ['00000000-0000-0000-0000-000000000000']
    )
    q.orWhereIn(
      'messages.identity_id',
      identityIds.length ? identityIds : ['00000000-0000-0000-0000-000000000000']
    )
  })
}

export function presentSummary(m: Message) {
  return {
    id: m.id,
    direction: m.direction,
    status: m.status,
    mailboxId: m.mailboxId,
    identityId: m.identityId,
    threadId: m.threadId,
    subject: m.subject,
    fromAddress: m.fromAddress,
    fromName: m.fromName,
    snippet: m.snippet,
    hasAttachments: m.hasAttachments,
    isRead: m.isRead,
    isArchived: m.isArchived,
    sizeBytes: m.sizeBytes,
    receivedAt: m.receivedAt?.toISO() ?? null,
    sentAt: m.sentAt?.toISO() ?? null,
    scheduledAt: m.scheduledAt?.toISO() ?? null,
    createdAt: m.createdAt.toISO(),
    to:
      (m.$preloaded.recipients as MessageRecipient[] | undefined)
        ?.filter((r) => r.kind === 'to')
        .map((r) => r.address) ?? undefined,
  }
}

export class MessagesService {
  async list(principal: Principal, filters: MessageFilters) {
    new PermissionEvaluator(principal).require('messages:read')
    const query = Message.query().preload('recipients', (q) => q.where('kind', 'to'))
    scopeToPrincipal(query, principal)
    if (filters.mailboxId) query.where('mailbox_id', filters.mailboxId)
    if (filters.identityId) query.where('identity_id', filters.identityId)
    if (filters.direction) query.where('direction', filters.direction)
    if (filters.status) query.where('status', filters.status)
    if (filters.threadId) query.where('thread_id', filters.threadId)
    if (filters.unread !== undefined) query.where('is_read', !filters.unread)
    query.where('is_archived', filters.archived ?? false)
    if (filters.from) query.whereILike('from_address', `%${filters.from.replace(/[%_]/g, '')}%`)
    if (filters.dateFrom)
      query.where('created_at', '>=', DateTime.fromISO(filters.dateFrom).toSQL()!)
    if (filters.dateTo) query.where('created_at', '<=', DateTime.fromISO(filters.dateTo).toSQL()!)
    if (filters.q?.trim()) {
      const q = filters.q.trim().slice(0, 200)
      query.where((sub) => {
        sub.whereRaw("search_vector @@ websearch_to_tsquery('simple', ?)", [q])
        sub.orWhereILike('subject', `%${q.replace(/[%_]/g, '')}%`)
        sub.orWhereILike('from_address', `%${q.replace(/[%_]/g, '')}%`)
      })
    }
    const page = await query
      .orderByRaw('coalesce(received_at, sent_at, created_at) desc')
      .paginate(filters.page ?? 1, Math.min(filters.perPage ?? 25, 100))
    return {
      data: page.all().map(presentSummary),
      meta: {
        total: page.total,
        perPage: page.perPage,
        currentPage: page.currentPage,
        lastPage: page.lastPage,
      },
    }
  }

  async findAuthorized(principal: Principal, id: string, mode: 'read' | 'write' = 'read') {
    if (!/^[0-9a-f-]{36}$/i.test(id ?? '')) throw ApiError.notFound('message')
    const message = await Message.query()
      .where('id', id)
      .where('workspace_id', principal.workspaceId)
      .whereNull('deleted_at')
      .first()
    if (!message) throw ApiError.notFound('message')
    const evaluator = new PermissionEvaluator(principal)
    const target = {
      workspaceId: message.workspaceId,
      mailboxId: message.mailboxId,
      identityId: message.identityId,
    }
    if (mode === 'read') evaluator.requireMessageRead(target)
    else evaluator.requireMessageWrite(target)
    return message
  }

  async detail(
    principal: Principal,
    id: string,
    options: { allowRemoteImages?: boolean; attachmentUrl: (attachmentId: string) => string }
  ) {
    const message = await this.findAuthorized(principal, id)
    await message.load('recipients')
    await message.load('attachments', (q) => q.whereNull('deleted_at'))
    const byCid = new Map(
      message.attachments.filter((a) => a.contentId).map((a) => [a.contentId!, a.id])
    )
    const sanitized = message.htmlBody
      ? sanitizeEmailHtml(message.htmlBody, {
          allowRemoteImages: options.allowRemoteImages,
          resolveCid: (cid) => (byCid.has(cid) ? options.attachmentUrl(byCid.get(cid)!) : null),
        })
      : null
    return {
      ...presentSummary(message),
      messageIdHeader: message.messageIdHeader,
      inReplyTo: message.inReplyTo,
      references: message.references,
      replyTo: message.replyTo,
      textBody: message.textBody,
      html: sanitized?.html ?? null,
      blockedRemoteResources: sanitized?.blockedRemoteResources ?? 0,
      headers: message.headers,
      recipients: message.recipients.map((r) => ({
        kind: r.kind,
        address: r.address,
        name: r.name,
        deliveryStatus: r.deliveryStatus,
        deliveryDetail: r.deliveryDetail,
      })),
      attachments: message.attachments.map((a) => ({
        id: a.id,
        filename: a.filename,
        contentType: a.contentType,
        sizeBytes: a.sizeBytes,
        inline: a.inline,
        contentId: a.contentId,
        sha256: a.sha256,
      })),
      providerConnectionId: message.providerConnectionId,
      providerMessageId: message.providerMessageId,
      error: message.error,
      retryCount: message.retryCount,
      verdicts: message.verdicts,
      parseTruncated: message.parseTruncated,
      hasRaw: Boolean(message.rawObjectId),
    }
  }

  async thread(principal: Principal, threadId: string) {
    if (!/^[0-9a-f-]{36}$/i.test(threadId ?? '')) throw ApiError.notFound('thread')
    const query = Message.query()
      .where('thread_id', threadId)
      .preload('recipients', (q) => q.where('kind', 'to'))
    scopeToPrincipal(query, principal)
    const messages = await query.orderByRaw('coalesce(received_at, sent_at, created_at) asc')
    if (messages.length === 0) throw ApiError.notFound('thread')
    return { id: threadId, subject: messages[0]!.subject, messages: messages.map(presentSummary) }
  }

  async update(
    principal: Principal,
    id: string,
    input: { isRead?: boolean; isArchived?: boolean }
  ) {
    const message = await this.findAuthorized(principal, id, 'write')
    if (input.isRead !== undefined) message.isRead = input.isRead
    if (input.isArchived !== undefined) message.isArchived = input.isArchived
    await message.save()
    return message
  }

  /** Soft-deletes the message; stored bytes are purged by the retention job. */
  async remove(principal: Principal, id: string) {
    const message = await this.findAuthorized(principal, id, 'write')
    message.deletedAt = DateTime.now()
    await message.save()
    return message
  }

  async raw(principal: Principal, id: string) {
    const message = await this.findAuthorized(principal, id)
    if (!message.rawObjectId) throw ApiError.notFound('raw_message')
    const object = await StorageObject.findOrFail(message.rawObjectId)
    return { message, body: await storage.read(object) }
  }

  async attachment(principal: Principal, attachmentId: string) {
    new PermissionEvaluator(principal).require('attachments:read')
    if (!/^[0-9a-f-]{36}$/i.test(attachmentId ?? '')) throw ApiError.notFound('attachment')
    const attachment = await MessageAttachment.query()
      .where({ id: attachmentId, workspaceId: principal.workspaceId })
      .whereNull('deleted_at')
      .first()
    if (!attachment || !attachment.storageObjectId) throw ApiError.notFound('attachment')
    await this.findAuthorized(principal, attachment.messageId)
    const object = await StorageObject.findOrFail(attachment.storageObjectId)
    return { attachment, body: await storage.read(object) }
  }
}

export default new MessagesService()
