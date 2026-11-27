import env from '#start/env'
import { DateTime } from 'luxon'
import db from '@adonisjs/lucid/services/db'
import logger from '@adonisjs/core/services/logger'
import {
  attachmentKey,
  backoffDelay,
  incomingEventPayloadKey,
  parseMime,
  rawMessageKey,
  resolveRecipient,
  MimeTooLargeError,
} from '@relaynest/core'
import type { InboundEnvelope, QueueBatchItem, WebhookRequest } from '@relaynest/provider-contracts'
import IncomingEvent, { type StoredEnvelope } from '#models/incoming_event'
import Message from '#models/message'
import MessageAttachment from '#models/message_attachment'
import MessageRecipient from '#models/message_recipient'
import ProviderConnection from '#models/provider_connection'
import StorageObject from '#models/storage_object'
import type WebhookEndpoint from '#models/webhook_endpoint'
import Mailbox from '#models/mailbox'
import storage from '#services/storage_service'
import { instanceFor } from '#services/provider_factory'
import { endpointSecret } from '#services/webhook_endpoints_service'
import { loadRoutingContext } from '#services/routing_context'
import { assignThread } from '#services/threads_service'
import { enqueue } from '#services/queue'
import deliveryEvents from '#services/delivery_events_service'
import { ApiError } from '#services/api_error'

export const MAX_EVENT_ATTEMPTS = 12

function toStored(envelope: InboundEnvelope): StoredEnvelope {
  return {
    externalId: envelope.externalId,
    recipients: envelope.recipients,
    sender: envelope.sender,
    receivedAt: envelope.receivedAt.toISOString(),
    fetchRef: envelope.fetchRef,
    verdicts: envelope.verdicts,
  }
}

function snippetOf(text: string | null, html: string | null) {
  const source =
    text ?? (html ? html.replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ') : '')
  return source.replace(/\s+/g, ' ').trim().slice(0, 280)
}

function isUniqueViolation(error: unknown) {
  return (error as { code?: string }).code === '23505'
}

export class InboundService {
  /**
   * Persists an incoming event durably BEFORE the provider is acknowledged:
   * the raw payload (when present) is written to storage, then the event row
   * is inserted. Duplicate deliveries are ignored through the unique index.
   */
  async persistEnvelope(input: {
    workspaceId: string
    connectionId: string | null
    endpointId: string | null
    source: IncomingEvent['source']
    envelope: InboundEnvelope
    forcedMailboxId?: string
  }): Promise<{ event: IncomingEvent; duplicate: boolean }> {
    const existing = await IncomingEvent.query()
      .where({
        workspaceId: input.workspaceId,
        source: input.source,
        externalId: input.envelope.externalId,
      })
      .if(input.connectionId, (q) => q.where('providerConnectionId', input.connectionId!))
      .first()
    if (existing) return { event: existing, duplicate: true }
    const id = crypto.randomUUID()
    let payloadObjectId: string | null = null
    if (input.envelope.rawMime) {
      const object = await storage.put({
        workspaceId: input.workspaceId,
        key: incomingEventPayloadKey(input.workspaceId, id),
        body: input.envelope.rawMime,
        kind: 'incoming_payload',
        contentType: 'message/rfc822',
      })
      payloadObjectId = object.id
    }
    const stored = toStored(input.envelope)
    if (input.forcedMailboxId)
      stored.fetchRef = { ...stored.fetchRef, forcedMailboxId: input.forcedMailboxId }
    try {
      const event = await IncomingEvent.create({
        id,
        workspaceId: input.workspaceId,
        providerConnectionId: input.connectionId,
        webhookEndpointId: input.endpointId,
        source: input.source,
        externalId: input.envelope.externalId,
        status: 'pending',
        envelope: stored,
        payloadObjectId,
        attempts: 0,
        rejectedRecipients: [],
      })
      await enqueue('inbound', 'process', { eventId: event.id }, { jobId: `in-${event.id}` })
      return { event, duplicate: false }
    } catch (error) {
      if (isUniqueViolation(error)) {
        const event = await IncomingEvent.query()
          .where({
            workspaceId: input.workspaceId,
            externalId: input.envelope.externalId,
            source: input.source,
          })
          .firstOrFail()
        return { event, duplicate: true }
      }
      throw error
    }
  }

  /** Handles an inbound webhook: verify → parse → persist. Throws on any failure so the provider retries. */
  async handleWebhook(endpoint: WebhookEndpoint, request: WebhookRequest) {
    const connection = await ProviderConnection.findOrFail(endpoint.providerConnectionId)
    const provider = await instanceFor(connection as ProviderConnection & { kind: 'email' })
    if (!provider.receiving?.parseInboundWebhook)
      throw new ApiError('provider_cannot_receive', 422, { provider: connection.name })
    await provider.receiving.verifyInboundWebhook?.(request, endpointSecret(endpoint))
    const envelopes = await provider.receiving.parseInboundWebhook(request)
    // Raw-MIME webhook senders (Cloudflare Worker, generic) can reject at SMTP time: refuse unknown recipients.
    if (connection.providerKey === 'cloudflare' || connection.providerKey === 'generic-webhook') {
      for (const envelope of envelopes) {
        const ctx = await loadRoutingContext(connection.workspaceId, envelope.recipients)
        if (!envelope.recipients.some((r) => resolveRecipient(r, ctx).accepted))
          throw new ApiError('recipient_rejected', 422)
      }
    }
    const results = []
    for (const envelope of envelopes) {
      results.push(
        await this.persistEnvelope({
          workspaceId: connection.workspaceId,
          connectionId: connection.id,
          endpointId: endpoint.id,
          source: 'webhook',
          envelope,
        })
      )
    }
    endpoint.lastReceivedAt = DateTime.now()
    endpoint.failureCount = 0
    await endpoint.save()
    return results.map((r) => ({ eventId: r.event.id, duplicate: r.duplicate }))
  }

  /** Queue-based receivers (SES/SQS): persist, then acknowledge the queue message. */
  async handleQueueItem(connection: ProviderConnection, item: QueueBatchItem) {
    if (item.envelope)
      await this.persistEnvelope({
        workspaceId: connection.workspaceId,
        connectionId: connection.id,
        endpointId: null,
        source: 'queue',
        envelope: item.envelope,
      })
    if (item.deliveryEvents?.length) await deliveryEvents.record(connection, item.deliveryEvents)
    await item.acknowledge()
  }

  /** Worker: turns a durable incoming event into stored, routed messages. Idempotent. */
  async process(eventId: string) {
    const claimed = await db
      .from('incoming_events')
      .where('id', eventId)
      .whereIn('status', ['pending', 'failed'])
      .update({ status: 'processing', attempts: db.raw('attempts + 1'), updated_at: new Date() }, [
        'id',
      ])
    if (claimed.length === 0) return { skipped: true }
    const event = await IncomingEvent.findOrFail(eventId)
    try {
      const result = await this.#process(event)
      return result
    } catch (error) {
      const permanent = error instanceof MimeTooLargeError
      const dead = permanent || event.attempts >= MAX_EVENT_ATTEMPTS
      event.merge({
        status: dead ? 'dead' : 'failed',
        lastError: (error as Error).message.slice(0, 2000),
        nextAttemptAt: dead
          ? null
          : DateTime.now().plus({
              milliseconds: backoffDelay(event.attempts, 5000, 30 * 60 * 1000),
            }),
      })
      await event.save()
      logger.warn({ eventId, attempts: event.attempts, dead }, 'incoming event processing failed')
      if (!dead) throw error
      return { dead: true }
    }
  }

  async #process(event: IncomingEvent) {
    const connection = event.providerConnectionId
      ? await ProviderConnection.find(event.providerConnectionId)
      : null
    const envelope: InboundEnvelope = {
      ...event.envelope,
      receivedAt: new Date(event.envelope.receivedAt),
    }

    // 1. Obtain the raw message and make sure it is in final storage.
    let rawObject: StorageObject
    let raw: Buffer
    let fetchedFromProvider = false
    if (event.payloadObjectId) {
      rawObject = await StorageObject.findOrFail(event.payloadObjectId)
      raw = await storage.read(rawObject)
    } else {
      if (!connection) throw new Error('Provider connection missing for an event without payload')
      const provider = await instanceFor(connection as ProviderConnection & { kind: 'email' })
      if (!provider.receiving?.fetchRawMessage)
        throw new Error('Provider cannot fetch raw messages')
      raw = await provider.receiving.fetchRawMessage(envelope)
      rawObject = await storage.put({
        workspaceId: event.workspaceId,
        key: rawMessageKey(event.workspaceId, 'inbound', event.id),
        body: raw,
        kind: 'raw_message',
        contentType: 'message/rfc822',
      })
      event.payloadObjectId = rawObject.id
      await event.save()
      fetchedFromProvider = true
    }
    const max = env.get('MAX_MESSAGE_BYTES', 26214400) * 2
    const parsed = await parseMime(raw, {
      maxBytes: max,
      maxAttachments: 200,
      maxHeaderCount: 1000,
    })

    // 2. Route recipients to mailboxes (unknown recipients are rejected unless catch-all is enabled).
    const forcedMailboxId = (event.envelope.fetchRef as { forcedMailboxId?: string } | undefined)
      ?.forcedMailboxId
    const recipients = envelope.recipients.length
      ? envelope.recipients
      : [...parsed.to, ...parsed.cc].map((r) => r.address)
    const targets = new Map<
      string,
      { identityId: string | null; recipients: string[]; forwardTo: string[] }
    >()
    const rejected: Array<{ recipient: string; reason: string }> = []
    if (forcedMailboxId && (await Mailbox.find(forcedMailboxId))) {
      targets.set(forcedMailboxId, { identityId: null, recipients, forwardTo: [] })
    } else {
      const ctx = await loadRoutingContext(event.workspaceId, recipients)
      for (const recipient of recipients) {
        const decision = resolveRecipient(recipient, ctx)
        if (!decision.accepted) {
          rejected.push({ recipient: decision.recipient, reason: decision.reason })
          continue
        }
        if (!decision.mailboxId) continue
        const target = targets.get(decision.mailboxId) ?? {
          identityId: decision.identityId,
          recipients: [],
          forwardTo: [],
        }
        target.recipients.push(decision.recipient)
        target.forwardTo.push(...decision.forwardTo)
        targets.set(decision.mailboxId, target)
      }
    }

    // 3. Store attachments once, then create one message per destination mailbox.
    const now = DateTime.now()
    const receivedAt = DateTime.fromJSDate(envelope.receivedAt)
    const attachmentObjects: Array<{
      meta: (typeof parsed.attachments)[number]
      object: StorageObject
    }> = []
    if (targets.size > 0) {
      for (const att of parsed.attachments) {
        const existing = attachmentObjects.find((a) => a.meta.sha256 === att.sha256)
        const object =
          existing?.object ??
          (await storage.put({
            workspaceId: event.workspaceId,
            key: attachmentKey(event.workspaceId, event.id, att.sha256),
            body: att.content,
            kind: 'attachment',
            contentType: att.contentType,
          }))
        attachmentObjects.push({ meta: att, object })
      }
    }
    const messageIds: string[] = []
    await db.transaction(async (trx) => {
      for (const [mailboxId, target] of targets) {
        const idempotencyKey = `in:${event.id}:${mailboxId}`
        const exists = await Message.query({ client: trx })
          .where({ workspaceId: event.workspaceId, idempotencyKey })
          .first()
        if (exists) {
          messageIds.push(exists.id)
          continue
        }
        const thread = await assignThread(
          {
            workspaceId: event.workspaceId,
            inReplyTo: parsed.inReplyTo,
            references: parsed.references,
            subject: parsed.subject,
            at: receivedAt,
          },
          trx
        )
        const message = await Message.create(
          {
            workspaceId: event.workspaceId,
            direction: 'inbound',
            status: 'received',
            mailboxId,
            identityId: target.identityId,
            threadId: thread.id,
            messageIdHeader: parsed.messageId,
            inReplyTo: parsed.inReplyTo,
            references: parsed.references,
            subject: parsed.subject,
            fromAddress: parsed.from?.address ?? envelope.sender ?? null,
            fromName: parsed.from?.name || null,
            replyTo: parsed.replyTo.map((r) => r.address),
            textBody: parsed.text,
            htmlBody: parsed.html,
            snippet: snippetOf(parsed.text, parsed.html),
            headers: parsed.headers,
            rawObjectId: rawObject.id,
            sizeBytes: raw.length,
            hasAttachments: parsed.attachments.some((a) => !a.inline),
            isRead: false,
            isArchived: false,
            providerConnectionId: connection?.id ?? null,
            providerMessageId: envelope.externalId,
            retryCount: 0,
            verdicts: envelope.verdicts ?? {},
            parseTruncated: parsed.truncated,
            idempotencyKey,
            receivedAt,
          },
          { client: trx }
        )
        messageIds.push(message.id)
        const recipientRows = [
          ...parsed.to.map((r) => ({ kind: 'to' as const, ...r })),
          ...parsed.cc.map((r) => ({ kind: 'cc' as const, ...r })),
          ...target.recipients.map((address) => ({ kind: 'envelope' as const, address, name: '' })),
        ]
        await MessageRecipient.createMany(
          recipientRows.map((r) => ({
            messageId: message.id,
            kind: r.kind,
            address: r.address,
            name: r.name || null,
          })),
          { client: trx }
        )
        for (const a of attachmentObjects) {
          await MessageAttachment.create(
            {
              workspaceId: event.workspaceId,
              messageId: message.id,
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
      }
      if (rawObject.kind === 'incoming_payload' && targets.size > 0) {
        await StorageObject.query({ client: trx })
          .where('id', rawObject.id)
          .update({ kind: 'raw_message' })
      }
      await IncomingEvent.query({ client: trx })
        .where('id', event.id)
        .update({
          status: targets.size > 0 ? 'processed' : 'ignored',
          messageId: messageIds[0] ?? null,
          rejectedRecipients: JSON.stringify(rejected),
          processedAt: now.toSQL(),
          lastError: null,
          nextAttemptAt: null,
        })
    })

    // 4. Only now that the message is durably stored may the provider-side copy be released.
    if (fetchedFromProvider && connection) {
      const provider = await instanceFor(connection as ProviderConnection & { kind: 'email' })
      await provider.receiving
        ?.releaseRawMessage?.(envelope)
        .catch((error: Error) =>
          logger.warn({ eventId: event.id, err: error.message }, 'could not release provider copy')
        )
    }
    // Alias forwarding is delivered through the outbound pipeline.
    for (const target of targets.values()) {
      if (target.forwardTo.length)
        await enqueue('outbound', 'forward-inbound', {
          eventId: event.id,
          forwardTo: target.forwardTo,
          recipient: target.recipients[0],
        })
    }
    void now
    return { messageIds, rejected }
  }

  /** Re-enqueues events left pending (e.g. Redis was down) or due for retry. */
  async sweep() {
    const due = await IncomingEvent.query()
      .where((q) => {
        q.where('status', 'pending').where(
          'created_at',
          '<',
          DateTime.now().minus({ minutes: 1 }).toSQL()!
        )
        q.orWhere((sub) =>
          sub.where('status', 'failed').where('next_attempt_at', '<=', DateTime.now().toSQL()!)
        )
        q.orWhere((sub) =>
          sub
            .where('status', 'processing')
            .where('updated_at', '<', DateTime.now().minus({ minutes: 15 }).toSQL()!)
        )
      })
      .limit(500)
    for (const event of due) {
      if (event.status === 'processing')
        await IncomingEvent.query().where('id', event.id).update({ status: 'failed' })
      await enqueue(
        'inbound',
        'process',
        { eventId: event.id },
        { jobId: `in-${event.id}-${event.attempts}` }
      )
    }
    return due.length
  }

  async retry(event: IncomingEvent) {
    event.merge({
      status: 'pending',
      nextAttemptAt: null,
      attempts: Math.min(event.attempts, MAX_EVENT_ATTEMPTS - 1),
    })
    await event.save()
    await enqueue(
      'inbound',
      'process',
      { eventId: event.id },
      { jobId: `in-${event.id}-retry-${Date.now()}` }
    )
  }
}

export default new InboundService()
