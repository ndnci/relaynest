import { DateTime } from 'luxon'
import { generateApiToken, type Principal } from '@relaynest/core'
import { isScope, type Scope } from '@relaynest/shared'
import ApiToken from '#models/api_token'
import EmailIdentity from '#models/email_identity'
import Mailbox from '#models/mailbox'
import { ApiError } from '#services/api_error'

export interface TokenInput {
  name: string
  kind: 'mcp' | 'api'
  scopes: string[]
  identityIds?: string[] | null
  mailboxIds?: string[] | null
  expiresInDays?: number | null
}

export function presentToken(t: ApiToken) {
  return {
    id: t.id,
    name: t.name,
    kind: t.kind,
    prefix: `rn_${t.publicId}_…`,
    scopes: t.scopes,
    identityIds: t.identityIds,
    mailboxIds: t.mailboxIds,
    expiresAt: t.expiresAt?.toISO() ?? null,
    revokedAt: t.revokedAt?.toISO() ?? null,
    lastUsedAt: t.lastUsedAt?.toISO() ?? null,
    lastUsedIp: t.lastUsedIp,
    active: t.isActive,
    createdAt: t.createdAt.toISO(),
  }
}

export class TokensService {
  async create(principal: Principal, input: TokenInput) {
    const scopes = [...new Set(input.scopes)]
    if (scopes.length === 0 || !scopes.every(isScope))
      throw new ApiError('token_scopes_invalid', 422)
    // No privilege escalation: a token can only carry scopes its creator holds.
    const missing = scopes.filter((s) => !principal.scopes.has(s as Scope))
    if (missing.length)
      throw new ApiError('token_scope_escalation', 403, { scopes: missing.join(', ') })
    if (input.identityIds?.length) {
      const count = await EmailIdentity.query()
        .where('workspaceId', principal.workspaceId)
        .whereIn('id', input.identityIds)
        .count('* as total')
      if (Number(count[0].$extras.total) !== new Set(input.identityIds).size)
        throw new ApiError('identity_not_found', 404)
    }
    if (input.mailboxIds?.length) {
      const count = await Mailbox.query()
        .where('workspaceId', principal.workspaceId)
        .whereIn('id', input.mailboxIds)
        .count('* as total')
      if (Number(count[0].$extras.total) !== new Set(input.mailboxIds).size)
        throw new ApiError('mailbox_not_found', 404)
    }
    const generated = generateApiToken('rn')
    const token = await ApiToken.create({
      workspaceId: principal.workspaceId,
      createdByUserId: principal.userId ?? null,
      name: input.name,
      kind: input.kind,
      publicId: generated.publicId,
      tokenHash: generated.hash,
      scopes: scopes as Scope[],
      identityIds: input.identityIds?.length ? input.identityIds : null,
      mailboxIds: input.mailboxIds?.length ? input.mailboxIds : null,
      expiresAt: input.expiresInDays ? DateTime.now().plus({ days: input.expiresInDays }) : null,
    })
    return { token, value: generated.token }
  }

  async revoke(token: ApiToken) {
    if (!token.revokedAt) {
      token.revokedAt = DateTime.now()
      await token.save()
    }
    return token
  }
}

export default new TokensService()
