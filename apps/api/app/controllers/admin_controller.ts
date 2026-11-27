import env from '#start/env'
import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import redis from '@adonisjs/redis/services/main'
import AuditLog from '#models/audit_log'
import IncomingEvent from '#models/incoming_event'
import ProviderConnection from '#models/provider_connection'
import RetentionPolicy from '#models/retention_policy'
import Workspace from '#models/workspace'
import storage from '#services/storage_service'
import retention from '#services/retention_service'
import inbound from '#services/inbound_service'
import { overview } from '#services/overview_service'
import { getQueue, QUEUES, type QueueName } from '#services/queue'
import { findInWorkspace } from '#services/scoped'
import { auditFromContext } from '#services/audit'
import { ApiError } from '#services/api_error'
import { instanceFor } from '#services/provider_factory'
import { retentionValidator, storageDefaultValidator } from '#validators/common'

export default class AdminController {
  async overview(ctx: HttpContext) {
    ctx.permissions.require('domains:read')
    return overview(ctx.principal!.workspaceId)
  }

  async audit(ctx: HttpContext) {
    ctx.permissions.require('audit:read')
    const q = ctx.request.qs()
    const query = AuditLog.query()
      .where('workspaceId', ctx.principal!.workspaceId)
      .orderBy('createdAt', 'desc')
    if (q.action) query.whereILike('action', `${String(q.action).replace(/[%_]/g, '')}%`)
    if (q.actorType) query.where('actorType', q.actorType)
    if (q.actorId) query.where('actorId', q.actorId)
    const page = await query.paginate(
      Number(q.page ?? 1) || 1,
      Math.min(Number(q.perPage ?? 50) || 50, 200)
    )
    return {
      data: page.all().map((a) => a.serialize()),
      meta: {
        total: page.total,
        perPage: page.perPage,
        currentPage: page.currentPage,
        lastPage: page.lastPage,
      },
    }
  }

  /** Storage summary: backend, usage by kind and ingress buffers. */
  async storage(ctx: HttpContext) {
    ctx.permissions.require('storage:read')
    const workspaceId = ctx.principal!.workspaceId
    const resolved = await storage.resolve(workspaceId)
    const byKind = await db
      .from('storage_objects')
      .where('workspace_id', workspaceId)
      .whereNull('deleted_at')
      .groupBy('kind')
      .select('kind', db.raw('count(*) as objects'), db.raw('coalesce(sum(size_bytes),0) as bytes'))
    const health = await resolved.provider.healthCheck()
    const sesConnections = await ProviderConnection.query().where({
      workspaceId,
      kind: 'email',
      providerKey: 'aws-ses',
    })
    return {
      backend: {
        connectionId: resolved.connection?.id ?? null,
        providerKey: resolved.provider.key,
        name: resolved.connection?.name ?? 'Built-in local storage',
        location: resolved.provider.location,
        isLocal: resolved.provider.key === 'local',
      },
      health,
      usage: byKind.map((r: { kind: string; objects: string; bytes: string }) => ({
        kind: r.kind,
        objects: Number(r.objects),
        bytes: Number(r.bytes),
      })),
      ingressBuffers: sesConnections.map((c) => ({
        connectionId: c.id,
        name: c.name,
        bucket: (c.config.ingressBucket as string) ?? null,
        region: (c.config.receivingRegion as string) ?? (c.config.region as string),
        deleteAfterStore: c.config.deleteFromIngressAfterStore !== false,
      })),
      retentionPolicies: (
        await RetentionPolicy.query().where('workspaceId', workspaceId).orderBy('createdAt')
      ).map((p) => p.serialize()),
    }
  }

  async setDefaultStorage(ctx: HttpContext) {
    ctx.permissions.requireAdmin('storage:manage')
    const { providerConnectionId } = await ctx.request.validateUsing(storageDefaultValidator)
    const workspace = await Workspace.findOrFail(ctx.principal!.workspaceId)
    if (providerConnectionId) {
      const connection = await findInWorkspace(
        ProviderConnection,
        providerConnectionId,
        workspace.id,
        'provider'
      )
      if (connection.kind !== 'storage') throw new ApiError('provider_wrong_kind', 422)
      const health = await (
        await instanceFor(connection as ProviderConnection & { kind: 'storage' })
      ).healthCheck()
      if (!health.ok) throw new ApiError('storage_unhealthy', 422, { detail: health.message ?? '' })
    }
    // Existing objects keep their backend reference; only new objects go to the new default.
    workspace.settings = { ...workspace.settings, defaultStorageConnectionId: providerConnectionId }
    await workspace.save()
    await auditFromContext(
      ctx,
      'storage.default',
      { type: 'workspace', id: workspace.id },
      { providerConnectionId }
    )
    return { defaultStorageConnectionId: providerConnectionId }
  }

  async storeRetention(ctx: HttpContext) {
    ctx.permissions.requireAdmin('storage:manage')
    const data = await ctx.request.validateUsing(retentionValidator)
    const policy = await RetentionPolicy.create({
      workspaceId: ctx.principal!.workspaceId,
      name: data.name,
      mailboxId: data.mailboxId ?? null,
      deleteMessagesAfterDays: data.deleteMessagesAfterDays ?? null,
      deleteAttachmentsAfterDays: data.deleteAttachmentsAfterDays ?? null,
      includeOutbound: data.includeOutbound ?? false,
      enabled: data.enabled ?? true,
    })
    await auditFromContext(
      ctx,
      'retention.create',
      { type: 'retention_policy', id: policy.id },
      data
    )
    return ctx.response.created(policy.serialize())
  }

  async updateRetention(ctx: HttpContext) {
    ctx.permissions.requireAdmin('storage:manage')
    const policy = await findInWorkspace(
      RetentionPolicy,
      ctx.params.id,
      ctx.principal!.workspaceId,
      'retention_policy'
    )
    const data = await ctx.request.validateUsing(retentionValidator)
    policy.merge({
      name: data.name,
      mailboxId: data.mailboxId ?? null,
      deleteMessagesAfterDays: data.deleteMessagesAfterDays ?? null,
      deleteAttachmentsAfterDays: data.deleteAttachmentsAfterDays ?? null,
      includeOutbound: data.includeOutbound ?? false,
      enabled: data.enabled ?? true,
    })
    await policy.save()
    await auditFromContext(
      ctx,
      'retention.update',
      { type: 'retention_policy', id: policy.id },
      data
    )
    return policy.serialize()
  }

  async destroyRetention(ctx: HttpContext) {
    ctx.permissions.requireAdmin('storage:manage')
    const policy = await findInWorkspace(
      RetentionPolicy,
      ctx.params.id,
      ctx.principal!.workspaceId,
      'retention_policy'
    )
    await policy.delete()
    await auditFromContext(ctx, 'retention.delete', { type: 'retention_policy', id: policy.id })
    return ctx.response.noContent()
  }

  async runRetention(ctx: HttpContext) {
    ctx.permissions.requireAdmin('storage:manage')
    const result = await retention.run(ctx.principal!.workspaceId)
    await auditFromContext(ctx, 'retention.run', undefined, result)
    return result
  }

  /** Workers, queues, SMTP gateway and MCP health for the settings page. */
  async system(ctx: HttpContext) {
    ctx.permissions.require('providers:read')
    const queues: Record<string, unknown> = {}
    let redisOk = true
    try {
      await redis.ping()
      for (const name of Object.keys(QUEUES) as QueueName[])
        queues[name] = await getQueue(name).getJobCounts(
          'waiting',
          'active',
          'delayed',
          'failed',
          'completed'
        )
    } catch {
      redisOk = false
    }
    const heartbeat = redisOk
      ? await redis.get('relaynest:worker:heartbeat').catch(() => null)
      : null
    const probe = async (url: string | undefined) => {
      if (!url) return { configured: false }
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(3000) })
        return { configured: true, ok: res.ok, detail: await res.json().catch(() => null) }
      } catch (error) {
        return { configured: true, ok: false, message: (error as Error).message }
      }
    }
    const smtpUrl = env.get('SMTP_GATEWAY_INTERNAL_URL')
    return {
      version: process.env.RELAYNEST_VERSION ?? '1.0.0',
      redis: { ok: redisOk },
      worker: heartbeat ? JSON.parse(heartbeat) : null,
      queues,
      smtpGateway: {
        ...(await probe(smtpUrl ? `http://${new URL(smtpUrl).hostname}:8025/health` : undefined)),
        publicHost: env.get('SMTP_GATEWAY_PUBLIC_HOST') ?? null,
        publicPort: env.get('SMTP_GATEWAY_PUBLIC_PORT', 587),
      },
      mcp: {
        ...(await probe(
          env.get('MCP_INTERNAL_URL') ? `${env.get('MCP_INTERNAL_URL')}/health` : undefined
        )),
        publicUrl: env.get('MCP_PUBLIC_URL') ?? null,
      },
      publicUrl: env.get('PUBLIC_URL'),
    }
  }

  async incomingEvents(ctx: HttpContext) {
    ctx.permissions.require('messages:read')
    ctx.permissions.requireAdmin('providers:read')
    const q = ctx.request.qs()
    const query = IncomingEvent.query()
      .where('workspaceId', ctx.principal!.workspaceId)
      .orderBy('createdAt', 'desc')
    if (q.status) query.where('status', q.status)
    const page = await query.paginate(Number(q.page ?? 1) || 1, 50)
    return {
      data: page.all().map((e) => ({
        id: e.id,
        source: e.source,
        externalId: e.externalId,
        status: e.status,
        attempts: e.attempts,
        lastError: e.lastError,
        recipients: e.envelope.recipients,
        rejectedRecipients: e.rejectedRecipients,
        messageId: e.messageId,
        createdAt: e.createdAt.toISO(),
        processedAt: e.processedAt?.toISO() ?? null,
      })),
      meta: {
        total: page.total,
        perPage: page.perPage,
        currentPage: page.currentPage,
        lastPage: page.lastPage,
      },
    }
  }

  async retryEvent(ctx: HttpContext) {
    ctx.permissions.requireAdmin('providers:manage')
    const event = await findInWorkspace(
      IncomingEvent,
      ctx.params.id,
      ctx.principal!.workspaceId,
      'incoming_event'
    )
    await inbound.retry(event)
    await auditFromContext(ctx, 'incoming_event.retry', { type: 'incoming_event', id: event.id })
    return { id: event.id, status: event.status }
  }
}
