import type { HttpContext } from '@adonisjs/core/http'
import ApiToken from '#models/api_token'
import tokens, { presentToken } from '#services/tokens_service'
import { findInWorkspace } from '#services/scoped'
import { auditFromContext } from '#services/audit'
import { tokenCreateValidator } from '#validators/common'

export default class TokensController {
  async index(ctx: HttpContext) {
    ctx.permissions.require('tokens:manage')
    const rows = await ApiToken.query()
      .where('workspaceId', ctx.principal!.workspaceId)
      .whereNot('kind', 'ai')
      .orderBy('createdAt', 'desc')
    return rows.map(presentToken)
  }

  /** The token value is returned only once. */
  async store(ctx: HttpContext) {
    ctx.permissions.requireAdmin('tokens:manage')
    const data = await ctx.request.validateUsing(tokenCreateValidator)
    const { token, value } = await tokens.create(ctx.principal!, data)
    await auditFromContext(
      ctx,
      'token.create',
      { type: 'api_token', id: token.id },
      { scopes: token.scopes, kind: token.kind }
    )
    return ctx.response.created({ token: presentToken(token), value })
  }

  async revoke(ctx: HttpContext) {
    ctx.permissions.requireAdmin('tokens:manage')
    const token = await findInWorkspace(
      ApiToken,
      ctx.params.id,
      ctx.principal!.workspaceId,
      'api_token'
    )
    await tokens.revoke(token)
    await auditFromContext(ctx, 'token.revoke', { type: 'api_token', id: token.id })
    return presentToken(token)
  }

  /** Lets a token introspect its own scopes (used by the MCP server). */
  async self(ctx: HttpContext) {
    const p = ctx.principal!
    return {
      type: p.type,
      id: p.id,
      workspaceId: p.workspaceId,
      scopes: [...p.scopes],
      identityIds: p.identityIds ? [...p.identityIds] : null,
      mailboxIds: p.mailboxIds ? [...p.mailboxIds] : null,
    }
  }
}
