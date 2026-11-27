import { DateTime } from 'luxon'
import logger from '@adonisjs/core/services/logger'
import Message from '#models/message'
import MessageAttachment from '#models/message_attachment'
import RetentionPolicy from '#models/retention_policy'
import StorageObject from '#models/storage_object'
import IncomingEvent from '#models/incoming_event'
import storage from '#services/storage_service'

async function purgeObject(id: string | null) {
  if (!id) return
  const object = await StorageObject.find(id)
  if (!object || object.deletedAt) return
  // Shared objects (same raw message delivered to several mailboxes) are kept while referenced.
  const stillUsed = await Message.query().where('rawObjectId', id).whereNull('deletedAt').first()
  const attachmentUse = await MessageAttachment.query()
    .where('storageObjectId', id)
    .whereNull('deletedAt')
    .first()
  const pendingEvent = await IncomingEvent.query()
    .where('payloadObjectId', id)
    .whereIn('status', ['pending', 'processing', 'failed'])
    .first()
  if (stillUsed || attachmentUse || pendingEvent) return
  await storage.remove(object)
}

export class RetentionService {
  /** Applies every enabled retention policy, then purges soft-deleted messages. */
  async run(workspaceId?: string) {
    const policies = await RetentionPolicy.query()
      .where('enabled', true)
      .if(workspaceId, (q) => q.where('workspaceId', workspaceId!))
    let deletedMessages = 0
    let deletedAttachments = 0
    for (const policy of policies) {
      if (policy.deleteMessagesAfterDays) {
        const cutoff = DateTime.now().minus({ days: policy.deleteMessagesAfterDays })
        const query = Message.query()
          .where('workspaceId', policy.workspaceId)
          .whereNull('deletedAt')
          .where('createdAt', '<', cutoff.toSQL()!)
        if (policy.mailboxId) query.where('mailboxId', policy.mailboxId)
        if (!policy.includeOutbound) query.where('direction', 'inbound')
        const expired = await query.limit(1000)
        for (const m of expired) {
          m.deletedAt = DateTime.now()
          await m.save()
        }
        deletedMessages += expired.length
      }
      if (policy.deleteAttachmentsAfterDays) {
        const cutoff = DateTime.now().minus({ days: policy.deleteAttachmentsAfterDays })
        const query = MessageAttachment.query()
          .where('workspaceId', policy.workspaceId)
          .whereNull('deletedAt')
          .where('createdAt', '<', cutoff.toSQL()!)
        if (policy.mailboxId)
          query.whereIn(
            'messageId',
            Message.query().select('id').where('mailboxId', policy.mailboxId)
          )
        const expired = await query.limit(1000)
        for (const a of expired) {
          a.deletedAt = DateTime.now()
          await a.save()
          await purgeObject(a.storageObjectId)
        }
        deletedAttachments += expired.length
      }
      policy.lastRunAt = DateTime.now()
      await policy.save()
    }
    // Purge bytes of soft-deleted messages after a 7-day grace period.
    const graceCutoff = DateTime.now().minus({ days: 7 })
    const purge = await Message.query()
      .whereNotNull('deletedAt')
      .where('deletedAt', '<', graceCutoff.toSQL()!)
      .limit(1000)
    for (const m of purge) {
      const attachments = await MessageAttachment.query().where('messageId', m.id)
      await m.delete()
      await purgeObject(m.rawObjectId)
      for (const a of attachments) await purgeObject(a.storageObjectId)
    }
    logger.info(
      { deletedMessages, deletedAttachments, purged: purge.length },
      'retention run complete'
    )
    return { deletedMessages, deletedAttachments, purged: purge.length }
  }
}

export default new RetentionService()
