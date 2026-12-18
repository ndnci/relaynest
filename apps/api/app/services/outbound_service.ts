import env from '#start/env'
import { DateTime } from 'luxon'
import db from '@adonisjs/lucid/services/db'
import {
  buildMime,
  generateMessageId,
  parseMime,
  rawMessageKey,
  attachmentKey,
  PermissionEvaluator,
  type Principal,
} from '@relaynest/core'
import { extractAddress, normalizeEmail, splitEmail, type SendEmailInput } from '@relaynest/shared'
import { ProviderError, type OutboundEmail } from '@relaynest/provider-contracts'
import Domain from '#models/domain'
import EmailIdentity from '#models/email_identity'
import EmailAlias from '#models/email_alias'
import Message from '#models/message'
import MessageRecipient from '#models/message_recipient'
import MessageAttachment from '#models/message_attachment'
import ProviderConnection from '#models/provider_connection'
import DeliveryAttempt from '#models/delivery_attempt'
import StorageObject from '#models/storage_object'
import SmtpCredential from '#models/smtp_credential'
import storage from '#services/storage_service'
import { instanceFor } from '#services/provider_factory'
import { assignThread, normalizeSubject } from '#services/threads_service'
import { enqueue } from '#services/queue'
import { ApiError } from '#services/api_error'

const MAX_BYTES = () => env.get('MAX_MESSAGE_BYTES', 26214400)

function snippetOf(text: string | null | undefined, html: string | null | undefined) {
  const source =
    text ?? (html ? html.replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ') : '')
  return source.replace(/\s+/g, ' ').trim().slice(0, 280)
}

function formatFrom(identity: EmailIdentity) {
  return identity.displayName
    ? `"${identity.displayName.replace(/["\\]/g, '')}" <${identity.address}>`
    : identity.address
}

function cleanList(list: string[] | undefined): string[] {
  const out: string[] = []
  for (const raw of list ?? []) {
    const address = normalizeEmail(extractAddress(raw))
    if (!address) throw new ApiError('recipient_invalid', 422, { address: raw })
    out.push(address)
  }
  return [...new Set(out)]
}

/** Picks the email provider used to send for an identity. */
async function sendingConnection(identity: EmailIdentity): Promise<ProviderConnection> {
  const domain = await Domain.findOrFail(identity.domainId)
  const id = identity.sendingProviderId ?? domain.emailProviderId
  const connection = id
    ? await ProviderConnection.find(id)
    : await ProviderConnection.query()
        .where({ workspaceId: identity.workspaceId, kind: 'email', isDefault: true })
        .first()
  if (!connection) throw new ApiError('no_sending_provider', 422, { address: identity.address })
  const instance = await instanceFor(connection as ProviderConnection & { kind: 'email' })
  if (!instance.capabilities.canSend || !instance.sending)
    throw new ApiError('provider_cannot_send', 422, { provider: connection.name })
  return connection
}

export interface QueuedMessageInput {
  workspaceId: string
  identity: EmailIdentity
  rawMime: Buffer
  envelopeFrom: string
  envelopeRecipients: string[]
  scheduledAt?: DateTime | null
  idempotencyKey?: string | null
  createdByTokenId?: string | null
  createdByUserId?: string | null
  smtpCredentialId?: string | null
}

export class OutboundService {
  async resolveIdentity(principal: Principal, input: { identityId?: string; from: string }) {
    const address = normalizeEmail(extractAddress(input.from))
    if (!address) throw new ApiError('sender_invalid', 422)
    let identity = input.identityId
      ? await EmailIdentity.query()
          .where({ id: input.identityId, workspaceId: principal.workspaceId })
          .first()
      : null
    if (!identity)
      identity = await EmailIdentity.query()
        .where({ address, workspaceId: principal.workspaceId })
        .first()
    if (!identity) {
      // Sending from an alias resolves to the identity owning it.
      const alias = await EmailAlias.query()
        .where({ address, workspaceId: principal.workspaceId, enabled: true })
        .whereNotNull('identity_id')
        .withScopes((s) => s.notExpired())
        .first()
      if (alias) identity = await EmailIdentity.find(alias.identityId!)
    }
    if (!identity) throw new ApiError('sender_unknown', 422, { address })
    const aliases = await EmailAlias.query()
      .where({ identityId: identity.id, enabled: true })
      .withScopes((s) => s.notExpired())
    if (identity.address !== address && !aliases.some((a) => a.address === address))
      throw new ApiError('sender_not_allowed', 403, { address })
    new PermissionEvaluator(principal).requireSendAs(identity.id)
    if (!identity.canSend) throw new ApiError('identity_cannot_send', 422)
    return { identity, fromAddress: address }
  }

  /** Builds and queues a message from structured API input (REST and MCP). */
  async send(
    principal: Principal,
    input: SendEmailInput & {
      idempotencyKey?: string | null
      references?: string[]
      inReplyTo?: string | null
    }
  ) {
    if (input.idempotencyKey) {
      const existing = await Message.query()
        .where({ workspaceId: principal.workspaceId, idempotencyKey: input.idempotencyKey })
        .first()
      if (existing) return existing
    }
    const { identity, fromAddress } = await this.resolveIdentity(principal, input)
    const to = cleanList(input.to)
    const cc = cleanList(input.cc)
    const bcc = cleanList(input.bcc)
    if (to.length + cc.length + bcc.length === 0) throw new ApiError('recipients_required', 422)
    if (to.length + cc.length + bcc.length > 100) throw new ApiError('recipients_too_many', 422)
    if (!input.text && !input.html) throw new ApiError('body_required', 422)
    const domain = splitEmail(fromAddress)!.domain
    const from = fromAddress === identity.address ? formatFrom(identity) : fromAddress
    const attachments = (input.attachments ?? []).map((a) => ({
      filename: a.filename,
      contentType: a.contentType ?? 'application/octet-stream',
      content: Buffer.from(a.contentBase64, 'base64'),
    }))
    const rawMime = await buildMime({
      from,
      to,
      cc,
      bcc,
      replyTo: input.replyTo ? cleanList(input.replyTo) : undefined,
      subject: input.subject,
      text: input.text,
      html: input.html,
      headers: input.headers,
      messageId: generateMessageId(domain),
      inReplyTo: input.inReplyTo ?? undefined,
      references: input.references,
      attachments,
    })
    const scheduledAt = input.scheduledAt ? DateTime.fromISO(input.scheduledAt) : null
    if (scheduledAt && (!scheduledAt.isValid || scheduledAt < DateTime.now().minus({ minutes: 1 })))
      throw new ApiError('schedule_invalid', 422)
    return this.queue(
      {
        workspaceId: principal.workspaceId,
        identity,
        rawMime,
        envelopeFrom: fromAddress,
        envelopeRecipients: [...to, ...cc, ...bcc],
        scheduledAt,
        idempotencyKey: input.idempotencyKey ?? null,
        createdByTokenId: principal.type === 'token' ? principal.id : null,
        createdByUserId: principal.type === 'user' ? principal.id : null,
      },
      { bcc }
    )
  }

  /** Persists a fully formed MIME message and enqueues delivery. Used by API and SMTP gateway. */
  async queue(input: QueuedMessageInput, extra: { bcc?: string[] } = {}): Promise<Message> {
    if (input.rawMime.length > MAX_BYTES())
      throw new ApiError('message_too_large', 413, { max: MAX_BYTES() })
    const parsed = await parseMime(input.rawMime)
    const connection = await sendingConnection(input.identity)
    const now = DateTime.now()
    const messageId = crypto.randomUUID()
    const target = await storage.resolve(input.workspaceId)
    const raw = await storage.put({
      workspaceId: input.workspaceId,
      key: rawMessageKey(input.workspaceId, 'outbound', messageId),
      body: input.rawMime,
      kind: 'raw_message',
      contentType: 'message/rfc822',
      target,
    })
    const attachmentObjects: Array<{
      meta: (typeof parsed.attachments)[number]
      object: StorageObject
      id: string
    }> = []
    for (const att of parsed.attachments) {
      const id = crypto.randomUUID()
      const object = await storage.put({
        workspaceId: input.workspaceId,
        key: attachmentKey(input.workspaceId, messageId, id),
        body: att.content,
        kind: 'attachment',
        contentType: att.contentType,
        target,
      })
      attachmentObjects.push({ meta: att, object, id })
    }
    const message = await db.transaction(async (trx) => {
      const thread = await assignThread(
        {
          workspaceId: input.workspaceId,
          inReplyTo: parsed.inReplyTo,
          references: parsed.references,
          subject: parsed.subject,
          at: now,
        },
        trx
      )
      const msg = new Message()
      msg.useTransaction(trx)
      msg.id = messageId
      msg.merge({
        workspaceId: input.workspaceId,
        direction: 'outbound',
        status: input.scheduledAt ? 'scheduled' : 'queued',
        mailboxId: input.identity.mailboxId,
        identityId: input.identity.id,
        threadId: thread.id,
        messageIdHeader: parsed.messageId,
        inReplyTo: parsed.inReplyTo,
        references: parsed.references,
        subject: parsed.subject,
        fromAddress: parsed.from?.address ?? input.envelopeFrom,
        fromName: parsed.from?.name || null,
        replyTo: parsed.replyTo.map((r) => r.address),
        textBody: parsed.text,
        htmlBody: parsed.html,
        snippet: snippetOf(parsed.text, parsed.html),
        headers: parsed.headers,
        rawObjectId: raw.id,
        sizeBytes: input.rawMime.length,
        hasAttachments: parsed.attachments.some((a) => !a.inline),
        isRead: true,
        isArchived: false,
        providerConnectionId: connection.id,
        retryCount: 0,
        verdicts: {},
        parseTruncated: parsed.truncated,
        idempotencyKey: input.idempotencyKey ?? null,
        createdByTokenId: input.createdByTokenId ?? null,
        createdByUserId: input.createdByUserId ?? null,
        smtpCredentialId: input.smtpCredentialId ?? null,
        scheduledAt: input.scheduledAt ?? null,
      })
      await msg.save()
      const recipients = [
        ...parsed.to.map((r) => ({ kind: 'to' as const, ...r })),
        ...parsed.cc.map((r) => ({ kind: 'cc' as const, ...r })),
        ...(extra.bcc ?? []).map((address) => ({ kind: 'bcc' as const, address, name: '' })),
      ]
      const listed = new Set(recipients.map((r) => r.address))
      for (const address of input.envelopeRecipients)
        if (!listed.has(address)) recipients.push({ kind: 'bcc', address, name: '' })
      await MessageRecipient.createMany(
        recipients.map((r) => ({
          messageId,
          kind: r.kind,
          address: r.address,
          name: r.name || null,
          deliveryStatus: 'queued',
        })),
        { client: trx }
      )
      for (const a of attachmentObjects) {
        await MessageAttachment.create(
          {
            id: a.id,
            workspaceId: input.workspaceId,
            messageId,
            filename: a.meta.filename,
            contentType: a.meta.contentType,
            sizeBytes: a.meta.size,
            sha256: a.meta.sha256,
            contentId: a.meta.contentId,
            inline: a.meta.inline,
            storageObjectId: a.object.id,
          },
          { client: trx }
        )
      }
      return msg
    })
    const delay = input.scheduledAt ? Math.max(0, input.scheduledAt.toMillis() - Date.now()) : 0
    await enqueue(
      'outbound',
      'send',
      { messageId: message.id },
      { jobId: `send-${message.id}`, delay }
    )
    return message
  }

  /** Queues a raw MIME message submitted through the SMTP gateway after enforcing sender rules. */
  async queueFromGateway(input: {
    credentialId: string
    envelopeFrom: string
    envelopeRecipients: string[]
    rawMime: Buffer
  }) {
    const credential = await SmtpCredential.query()
      .where({ id: input.credentialId, status: 'active', type: 'gateway' })
      .first()
    if (!credential) throw new ApiError('smtp_credential_revoked', 403)
    const identity = await EmailIdentity.findOrFail(credential.identityId)
    if (!identity.canSend) throw new ApiError('identity_cannot_send', 403)
    const allowed = new Set(credential.allowedSenders.map((s) => s.toLowerCase()))
    const envelopeFrom = normalizeEmail(input.envelopeFrom)
    if (!envelopeFrom || !allowed.has(envelopeFrom))
      throw new ApiError('sender_not_allowed', 403, { address: input.envelopeFrom })
    const parsed = await parseMime(input.rawMime)
    const headerFrom = parsed.from?.address?.toLowerCase()
    if (!headerFrom || !allowed.has(headerFrom))
      throw new ApiError('sender_not_allowed', 403, { address: headerFrom ?? '' })
    const recipients = cleanList(input.envelopeRecipients)
    if (recipients.length === 0 || recipients.length > 100)
      throw new ApiError('recipients_required', 422)
    return this.queue({
      workspaceId: credential.workspaceId,
      identity,
      rawMime: input.rawMime,
      envelopeFrom,
      envelopeRecipients: recipients,
      smtpCredentialId: credential.id,
    })
  }

  async reply(
    principal: Principal,
    original: Message,
    input: {
      from?: string
      identityId?: string
      text?: string
      html?: string
      replyAll?: boolean
      attachments?: SendEmailInput['attachments']
    }
  ) {
    await original.load('recipients')
    const identity =
      input.identityId || input.from
        ? null
        : original.identityId
          ? await EmailIdentity.find(original.identityId)
          : null
    const from = input.from ?? identity?.address
    if (!from && !input.identityId) throw new ApiError('sender_required', 422)
    const target =
      original.direction === 'inbound'
        ? original.replyTo.length
          ? original.replyTo
          : [original.fromAddress!]
        : original.recipients.filter((r) => r.kind === 'to').map((r) => r.address)
    const self = new Set([from?.toLowerCase()])
    const cc = input.replyAll
      ? original.recipients
          .filter((r) => (r.kind === 'to' || r.kind === 'cc') && !self.has(r.address))
          .map((r) => r.address)
          .filter((a) => !target.includes(a))
      : []
    const subject = /^re:/i.test(original.subject)
      ? original.subject
      : `Re: ${normalizeSubject(original.subject)}`
    return this.send(principal, {
      identityId: input.identityId ?? identity?.id,
      from: from ?? '',
      to: target,
      cc,
      subject,
      text: input.text,
      html: input.html,
      inReplyTo: original.messageIdHeader,
      references: [
        ...original.references,
        ...(original.messageIdHeader ? [original.messageIdHeader] : []),
      ],
      attachments: input.attachments,
    })
  }

  async forward(
    principal: Principal,
    original: Message,
    input: { from?: string; identityId?: string; to: string[]; text?: string }
  ) {
    const identity =
      !input.identityId && !input.from && original.identityId
        ? await EmailIdentity.find(original.identityId)
        : null
    await original.load('attachments', (q) => q.whereNull('deleted_at').where('inline', false))
    const attachments = []
    for (const att of original.attachments) {
      if (!att.storageObjectId) continue
      const body = await storage.read(await StorageObject.findOrFail(att.storageObjectId))
      attachments.push({
        filename: att.filename,
        contentType: att.contentType,
        contentBase64: body.toString('base64'),
      })
    }
    const header = `\n\n---------- Forwarded message ----------\nFrom: ${original.fromName ? `${original.fromName} <${original.fromAddress}>` : original.fromAddress}\nDate: ${(original.receivedAt ?? original.createdAt).toRFC2822()}\nSubject: ${original.subject}\n\n`
    return this.send(principal, {
      identityId: input.identityId ?? identity?.id,
      from: input.from ?? identity?.address ?? '',
      to: input.to,
      subject: /^fwd?:/i.test(original.subject)
        ? original.subject
        : `Fwd: ${normalizeSubject(original.subject)}`,
      text: `${input.text ?? ''}${header}${original.textBody ?? ''}`,
      attachments,
    })
  }

  /**
   * Worker: delivers a queued message through its provider. Idempotent: only
   * queued/scheduled/sending messages are processed; provider acceptance sets
   * `sent` (never `delivered`, which only comes from provider events).
   */
  async deliver(messageId: string, attempt: number, maxAttempts: number) {
    const message = await Message.find(messageId)
    if (!message || !['queued', 'scheduled', 'sending'].includes(message.status))
      return { skipped: true }
    const connection = message.providerConnectionId
      ? await ProviderConnection.find(message.providerConnectionId)
      : null
    if (!connection) {
      await this.#fail(
        message,
        attempt,
        null,
        new ProviderError(
          'relaynest',
          'invalid_config',
          'Sending provider connection no longer exists',
          { retryable: false }
        ),
        0
      )
      return { failed: true }
    }
    message.status = 'sending'
    await message.save()
    await message.load('recipients')
    await message.load('attachments')
    const raw = await storage.read(await StorageObject.findOrFail(message.rawObjectId!))
    const attachments = []
    for (const a of message.attachments) {
      if (!a.storageObjectId) continue
      attachments.push({
        filename: a.filename,
        contentType: a.contentType,
        content: await storage.read(await StorageObject.findOrFail(a.storageObjectId)),
        contentId: a.contentId ?? undefined,
        inline: a.inline,
      })
    }
    const headers: Record<string, string> = {}
    for (const h of message.headers)
      if (/^x-/i.test(h.name) || /^(in-reply-to|references|list-unsubscribe)$/i.test(h.name))
        headers[h.name] = h.value
    const fromHeader =
      message.headers.find((h) => h.name.toLowerCase() === 'from')?.value ?? message.fromAddress!
    const outbound: OutboundEmail = {
      from: fromHeader,
      to: message.recipients.filter((r) => r.kind === 'to').map((r) => r.address),
      cc: message.recipients.filter((r) => r.kind === 'cc').map((r) => r.address),
      bcc: message.recipients.filter((r) => r.kind === 'bcc').map((r) => r.address),
      replyTo: message.replyTo,
      subject: message.subject,
      text: message.textBody ?? undefined,
      html: message.htmlBody ?? undefined,
      headers,
      messageId: message.messageIdHeader ?? '',
      attachments,
      rawMime: raw,
      envelopeRecipients: message.recipients.map((r) => r.address),
      relaynestMessageId: message.id,
    }
    const started = Date.now()
    try {
      const provider = await instanceFor(connection as ProviderConnection & { kind: 'email' })
      if (!provider.sending)
        throw new ProviderError(connection.providerKey, 'unsupported', 'Provider cannot send', {
          retryable: false,
        })
      const result = await provider.sending.send(outbound)
      message.merge({
        status: 'sent',
        providerMessageId: result.providerMessageId,
        sentAt: DateTime.now(),
        error: null,
        retryCount: attempt - 1,
      })
      await message.save()
      await MessageRecipient.query()
        .where('messageId', message.id)
        .update({ deliveryStatus: 'sent', updatedAt: DateTime.now().toSQL() })
      await DeliveryAttempt.create({
        messageId: message.id,
        providerConnectionId: connection.id,
        smtpCredentialId: message.smtpCredentialId,
        attempt,
        outcome: 'accepted',
        providerMessageId: result.providerMessageId,
        durationMs: Date.now() - started,
      })
      return { sent: true, providerMessageId: result.providerMessageId }
    } catch (error) {
      const e =
        error instanceof ProviderError
          ? error
          : new ProviderError(connection.providerKey, 'unknown', (error as Error).message)
      const final = !e.retryable || attempt >= maxAttempts
      await this.#fail(message, attempt, connection.id, e, Date.now() - started, final)
      if (!final) throw e
      return { failed: true }
    }
  }

  async #fail(
    message: Message,
    attempt: number,
    connectionId: string | null,
    error: ProviderError,
    durationMs: number,
    final = true
  ) {
    await DeliveryAttempt.create({
      messageId: message.id,
      providerConnectionId: connectionId,
      smtpCredentialId: message.smtpCredentialId,
      attempt,
      outcome: final ? 'failed' : 'retrying',
      errorCode: error.code,
      errorMessage: error.message.slice(0, 2000),
      durationMs,
    })
    message.merge({
      status: final ? (error.code === 'rejected' ? 'rejected' : 'failed') : 'queued',
      error: {
        code: error.code,
        message: error.message.slice(0, 2000),
        retryable: error.retryable,
      },
      retryCount: attempt,
    })
    await message.save()
    if (final)
      await MessageRecipient.query()
        .where('messageId', message.id)
        .update({
          deliveryStatus: message.status,
          deliveryDetail: error.message.slice(0, 500),
          updatedAt: DateTime.now().toSQL(),
        })
  }
}

export default new OutboundService()

/** Re-sends an inbound message to an alias's external forwarding targets. */
export async function forwardInbound(eventId: string, forwardTo: string[], recipient: string) {
  const { default: IncomingEvent } = await import('#models/incoming_event')
  const event = await IncomingEvent.findOrFail(eventId)
  if (!event.payloadObjectId) return { skipped: true }
  const alias = await EmailAlias.query()
    .where({ workspaceId: event.workspaceId, address: recipient })
    .withScopes((s) => s.notExpired())
    .first()
  const identity = alias?.identityId ? await EmailIdentity.find(alias.identityId) : null
  if (!alias || !identity || !identity.canSend) return { skipped: true }
  const raw = await storage.read(await StorageObject.findOrFail(event.payloadObjectId))
  const parsed = await parseMime(raw)
  const domain = splitEmail(alias.address)!.domain
  const sender = parsed.from?.name || parsed.from?.address || 'unknown sender'
  const rawMime = await buildMime({
    from: `"${sender.replace(/["\\]/g, '')} via Relaynest" <${alias.address}>`,
    to: forwardTo,
    replyTo: parsed.from ? [parsed.from.address] : undefined,
    subject: parsed.subject,
    text: parsed.text ?? undefined,
    html: parsed.html ?? undefined,
    messageId: generateMessageId(domain),
    headers: { 'X-Relaynest-Forwarded-For': recipient },
    attachments: parsed.attachments.map((a) => ({
      filename: a.filename,
      contentType: a.contentType,
      content: a.content,
      contentId: a.contentId ?? undefined,
      inline: a.inline,
    })),
  })
  const service = new OutboundService()
  return service.queue({
    workspaceId: event.workspaceId,
    identity,
    rawMime,
    envelopeFrom: alias.address,
    envelopeRecipients: forwardTo,
    idempotencyKey: `fwd:${event.id}:${recipient}`,
  })
}
