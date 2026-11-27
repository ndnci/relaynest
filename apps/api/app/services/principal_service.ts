import { DateTime } from 'luxon'
import { parseApiToken, safeEqual, sha256Hex, type Principal } from '@relaynest/core'
import { ROLE_SCOPES, type Scope, type WorkspaceRole } from '@relaynest/shared'
import ApiToken from '#models/api_token'
import WorkspaceMember from '#models/workspace_member'
import type User from '#models/user'

export function principalForMember(user: User, member: WorkspaceMember): Principal {
  return {
    type: 'user',
    id: user.id,
    userId: user.id,
    workspaceId: member.workspaceId,
    scopes: new Set<Scope>(ROLE_SCOPES[member.role as WorkspaceRole]),
    identityIds: null,
    mailboxIds: null,
  }
}

export function principalForToken(token: ApiToken): Principal {
  return {
    type: 'token',
    id: token.id,
    workspaceId: token.workspaceId,
    scopes: new Set(token.scopes),
    identityIds: token.identityIds ? new Set(token.identityIds) : null,
    mailboxIds: token.mailboxIds ? new Set(token.mailboxIds) : null,
    userId: token.createdByUserId ?? undefined,
  }
}

/** Verifies a bearer token. Returns null for unknown, revoked or expired tokens. */
export async function verifyBearerToken(raw: string, ip: string | null): Promise<ApiToken | null> {
  const parsed = parseApiToken(raw)
  if (!parsed || parsed.prefix !== 'rn') return null
  const token = await ApiToken.findBy('publicId', parsed.publicId)
  if (!token || !safeEqual(token.tokenHash, sha256Hex(raw)) || !token.isActive) return null
  // Throttle last-used writes to one per minute.
  if (!token.lastUsedAt || token.lastUsedAt < DateTime.now().minus({ minutes: 1 })) {
    token.lastUsedAt = DateTime.now()
    token.lastUsedIp = ip
    await token.save()
  }
  return token
}

export async function membershipFor(userId: string, workspaceId?: string | null) {
  const query = WorkspaceMember.query().where('userId', userId).orderBy('createdAt', 'asc')
  if (workspaceId) query.where('workspaceId', workspaceId)
  return query.first()
}
