import type { HttpContext } from '@adonisjs/core/http'
import AuditLog from '#models/audit_log'
import type { Principal } from '@relaynest/core'

export interface AuditInput {
  workspaceId: string | null
  action: string
  targetType?: string
  targetId?: string
  metadata?: Record<string, unknown>
  principal?: Principal | null
  actorLabel?: string
  ip?: string | null
  requestId?: string | null
}

/** Writes an audit event. Metadata must never contain secrets. */
export async function audit(input: AuditInput) {
  await AuditLog.create({
    workspaceId: input.workspaceId,
    actorType: input.principal?.type ?? 'system',
    actorId: input.principal?.id ?? null,
    actorLabel: input.actorLabel ?? null,
    action: input.action,
    targetType: input.targetType ?? null,
    targetId: input.targetId ?? null,
    metadata: input.metadata ?? {},
    ip: input.ip ?? null,
    requestId: input.requestId ?? null,
  })
}

/** Convenience wrapper using the request context. */
export function auditFromContext(
  ctx: HttpContext,
  action: string,
  target?: { type: string; id: string },
  metadata?: Record<string, unknown>
) {
  return audit({
    workspaceId: ctx.principal?.workspaceId ?? null,
    action,
    targetType: target?.type,
    targetId: target?.id,
    metadata,
    principal: ctx.principal,
    actorLabel: ctx.actorLabel,
    ip: ctx.request.ip(),
    requestId: ctx.request.id() ?? null,
  })
}
