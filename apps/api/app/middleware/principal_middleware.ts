import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import { PermissionEvaluator } from '@relaynest/core'
import {
  membershipFor,
  principalForMember,
  principalForToken,
  verifyBearerToken,
} from '#services/principal_service'
import { ApiError } from '#services/api_error'
import { audit } from '#services/audit'

/**
 * Resolves the request principal from a bearer API/MCP token or the session
 * user + selected workspace (`x-workspace-id`). The same principal drives
 * authorization for REST, MCP (which calls REST) and SMTP gateway submissions.
 */
export default class PrincipalMiddleware {
  async handle(ctx: HttpContext, next: NextFn, options: { optional?: boolean } = {}) {
    const header = ctx.request.header('authorization')
    if (header?.startsWith('Bearer ')) {
      const token = await verifyBearerToken(header.slice(7).trim(), ctx.request.ip())
      if (!token) throw new ApiError('unauthenticated', 401)
      ctx.principal = principalForToken(token)
      ctx.actorLabel = `token:${token.name}`
      const tool = ctx.request.header('x-relaynest-mcp-tool')
      if (tool && /^[a-z_]{1,64}$/.test(tool)) {
        // The in-app assistant uses the same tools as MCP clients, through its own short-lived tokens.
        const assistant = token.kind === 'ai'
        ctx.actorLabel = assistant ? token.name : `mcp:${token.name}`
        await audit({
          workspaceId: token.workspaceId,
          action: assistant ? 'ai.tool_call' : 'mcp.tool_call',
          targetType: 'mcp_tool',
          targetId: tool,
          principal: ctx.principal,
          actorLabel: ctx.actorLabel,
          ip: ctx.request.ip(),
          requestId: ctx.request.id() ?? null,
          metadata: { method: ctx.request.method(), path: ctx.request.url() },
        })
      }
    } else if (await ctx.auth.use('web').check()) {
      const user = ctx.auth.use('web').user!
      if (!user.isActive) throw new ApiError('account_disabled', 403)
      const member = await membershipFor(user.id, ctx.request.header('x-workspace-id'))
      if (!member) throw new ApiError('workspace_forbidden', 403)
      ctx.principal = principalForMember(user, member)
      ctx.actorLabel = user.email
    } else if (!options.optional) {
      throw new ApiError('unauthenticated', 401)
    } else {
      ctx.principal = null
    }
    if (ctx.principal) ctx.permissions = new PermissionEvaluator(ctx.principal)
    return next()
  }
}
