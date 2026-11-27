import db from '@adonisjs/lucid/services/db'
import AuditLog from '#models/audit_log'
import ProviderConnection from '#models/provider_connection'

const count = async (
  table: string,
  workspaceId: string,
  extra?: (q: ReturnType<typeof db.from>) => void
) => {
  const q = db.from(table).where('workspace_id', workspaceId)
  extra?.(q)
  const row = await q.count('* as total').first()
  return Number(row?.total ?? 0)
}

export async function overview(workspaceId: string) {
  const since = new Date(Date.now() - 30 * 24 * 3600 * 1000)
  const [domains, identities, mailboxes, inbound30, outbound30, failed30, bounced30, complained30] =
    await Promise.all([
      count('domains', workspaceId),
      count('email_identities', workspaceId),
      count('mailboxes', workspaceId),
      count('messages', workspaceId, (q) =>
        q.where('direction', 'inbound').where('created_at', '>=', since)
      ),
      count('messages', workspaceId, (q) =>
        q.where('direction', 'outbound').where('created_at', '>=', since)
      ),
      count('messages', workspaceId, (q) =>
        q
          .where('direction', 'outbound')
          .whereIn('status', ['failed', 'rejected'])
          .where('created_at', '>=', since)
      ),
      count('messages', workspaceId, (q) =>
        q.where('direction', 'outbound').where('status', 'bounced').where('created_at', '>=', since)
      ),
      count('messages', workspaceId, (q) =>
        q
          .where('direction', 'outbound')
          .where('status', 'complained')
          .where('created_at', '>=', since)
      ),
    ])
  const daily = await db.rawQuery(
    `select to_char(date_trunc('day', created_at), 'YYYY-MM-DD') as day,
            count(*) filter (where direction = 'inbound') as inbound,
            count(*) filter (where direction = 'outbound') as outbound,
            count(*) filter (where direction = 'outbound' and status in ('failed','rejected','bounced','complained')) as failed
       from messages where workspace_id = ? and created_at >= ? group by 1 order by 1`,
    [workspaceId, since]
  )
  const storage = await db
    .from('storage_objects')
    .where('workspace_id', workspaceId)
    .whereNull('deleted_at')
    .select(db.raw('count(*) as objects'), db.raw('coalesce(sum(size_bytes),0) as bytes'))
    .first()
  const pendingEvents = await count('incoming_events', workspaceId, (q) =>
    q.whereIn('status', ['pending', 'processing', 'failed'])
  )
  const deadEvents = await count('incoming_events', workspaceId, (q) => q.where('status', 'dead'))
  const providers = await ProviderConnection.query()
    .where('workspaceId', workspaceId)
    .orderBy('kind')
  const activity = await AuditLog.query()
    .where('workspaceId', workspaceId)
    .orderBy('createdAt', 'desc')
    .limit(15)
  const delivered = outbound30 - failed30 - bounced30 - complained30
  return {
    counts: { domains, identities, mailboxes },
    volume30d: {
      inbound: inbound30,
      outbound: outbound30,
      failed: failed30,
      bounced: bounced30,
      complained: complained30,
    },
    rates: {
      bounceRate: outbound30 ? bounced30 / outbound30 : 0,
      complaintRate: outbound30 ? complained30 / outbound30 : 0,
      successRate: outbound30 ? Math.max(delivered, 0) / outbound30 : 0,
    },
    daily: (
      daily.rows as Array<{ day: string; inbound: string; outbound: string; failed: string }>
    ).map((r) => ({
      day: r.day,
      inbound: Number(r.inbound),
      outbound: Number(r.outbound),
      failed: Number(r.failed),
    })),
    storage: { objects: Number(storage?.objects ?? 0), bytes: Number(storage?.bytes ?? 0) },
    pipeline: { pendingEvents, deadEvents },
    providers: providers.map((p) => ({
      id: p.id,
      name: p.name,
      kind: p.kind,
      providerKey: p.providerKey,
      status: p.status,
      lastCheckedAt: p.lastCheckedAt?.toISO() ?? null,
    })),
    activity: activity.map((a) => ({
      id: a.id,
      action: a.action,
      actorType: a.actorType,
      actorLabel: a.actorLabel,
      targetType: a.targetType,
      targetId: a.targetId,
      createdAt: a.createdAt.toISO(),
    })),
  }
}
