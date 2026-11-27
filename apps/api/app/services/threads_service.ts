import { type DateTime } from 'luxon'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import Message from '#models/message'
import MessageThread from '#models/message_thread'

export function normalizeSubject(subject: string) {
  return subject
    .replace(/^\s*((re|fw|fwd|aw|tr|sv)\s*(\[\d+\])?\s*:\s*)+/i, '')
    .trim()
    .slice(0, 998)
}

/**
 * Finds the thread of a message from In-Reply-To / References headers, or
 * creates a new one. Thread counters are updated in the same transaction.
 */
export async function assignThread(
  input: {
    workspaceId: string
    inReplyTo: string | null
    references: string[]
    subject: string
    at: DateTime
  },
  trx: TransactionClientContract
): Promise<MessageThread> {
  const ids = [input.inReplyTo, ...input.references]
    .filter((v): v is string => Boolean(v))
    .slice(-50)
  let thread: MessageThread | null = null
  if (ids.length) {
    const parent = await Message.query({ client: trx })
      .where('workspace_id', input.workspaceId)
      .whereIn('message_id_header', ids)
      .whereNotNull('thread_id')
      .orderBy('created_at', 'desc')
      .first()
    if (parent?.threadId)
      thread = await MessageThread.query({ client: trx })
        .where('id', parent.threadId)
        .forUpdate()
        .first()
  }
  if (!thread) {
    thread = await MessageThread.create(
      {
        workspaceId: input.workspaceId,
        subject: normalizeSubject(input.subject),
        messageCount: 0,
        lastMessageAt: input.at,
      },
      { client: trx }
    )
  }
  thread.messageCount += 1
  if (input.at > thread.lastMessageAt) thread.lastMessageAt = input.at
  thread.useTransaction(trx)
  await thread.save()
  return thread
}
