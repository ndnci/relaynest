import { DateTime } from 'luxon'
import type { DeliveryEvent } from '@relaynest/provider-contracts'
import Message from '#models/message'
import MessageRecipient from '#models/message_recipient'
import type ProviderConnection from '#models/provider_connection'
import ProviderEvent from '#models/provider_event'

/** Higher rank wins when consolidating recipient statuses into a message status. */
const RANK: Record<string, number> = {
  queued: 0,
  sending: 1,
  sent: 2,
  deferred: 3,
  delivered: 4,
  failed: 5,
  rejected: 6,
  bounced: 7,
  complained: 8,
}

function consolidate(statuses: string[]): string {
  const relevant = statuses.filter((s) => s in RANK)
  if (relevant.length === 0) return 'sent'
  if (relevant.every((s) => s === 'delivered')) return 'delivered'
  return relevant.reduce((best, s) => (RANK[s]! > RANK[best]! ? s : best), relevant[0]!)
}

export class DeliveryEventsService {
  /** Records provider events idempotently and applies them to messages. */
  async record(connection: ProviderConnection, events: DeliveryEvent[]) {
    let applied = 0
    for (const event of events) {
      if (event.type === 'opened' || event.type === 'clicked') continue
      const providerMessageId = event.providerMessageId.replace(/^<|>$/g, '')
      const message = await Message.query()
        .where({ providerConnectionId: connection.id, providerMessageId })
        .first()
      const row = await ProviderEvent.query()
        .where({ providerConnectionId: connection.id, externalEventId: event.externalEventId })
        .first()
      if (row) continue
      try {
        await ProviderEvent.create({
          workspaceId: connection.workspaceId,
          providerConnectionId: connection.id,
          externalEventId: event.externalEventId,
          type: event.type,
          providerMessageId,
          messageId: message?.id ?? null,
          recipient: event.recipient ?? null,
          bounceType: event.bounceType ?? null,
          description: event.description?.slice(0, 2000) ?? null,
          payload: event.raw ?? {},
          applied: Boolean(message),
          occurredAt: DateTime.fromJSDate(event.occurredAt),
        })
      } catch (error) {
        if ((error as { code?: string }).code === '23505') continue
        throw error
      }
      if (!message) continue
      const recipientStatus =
        event.type === 'bounced' && event.bounceType === 'transient' ? 'deferred' : event.type
      const query = MessageRecipient.query()
        .where('messageId', message.id)
        .whereNot('kind', 'envelope')
      if (event.recipient) query.where('address', event.recipient)
      const recipients = await query
      for (const r of recipients) {
        // Never downgrade a terminal status (e.g. delivered after complained).
        if (
          r.deliveryStatus &&
          (RANK[r.deliveryStatus] ?? 0) > (RANK[recipientStatus] ?? 0) &&
          recipientStatus !== 'complained'
        )
          continue
        r.merge({
          deliveryStatus: recipientStatus,
          deliveryDetail: event.description?.slice(0, 500) ?? r.deliveryDetail,
          updatedAt: DateTime.now(),
        })
        await r.save()
      }
      const all = await MessageRecipient.query()
        .where('messageId', message.id)
        .whereNot('kind', 'envelope')
      message.status = consolidate(all.map((r) => r.deliveryStatus ?? 'sent'))
      await message.save()
      applied++
    }
    return applied
  }
}

export default new DeliveryEventsService()
