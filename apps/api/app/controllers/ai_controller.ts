import type { HttpContext } from '@adonisjs/core/http'
import AiConversation from '#models/ai_conversation'
import AiMessage from '#models/ai_message'
import User from '#models/user'
import WorkspaceMember from '#models/workspace_member'
import { ApiError } from '#services/api_error'
import { auditFromContext } from '#services/audit'
import connections, {
  draftEndpoint,
  modelsFor,
  presentAiConnection,
  presentAiDefinitions,
} from '#services/ai/connections_service'
import assistant, { type AssistantEvent } from '#services/ai/assistant_service'
import { listModels } from '#services/ai/providers'
import {
  aiChatValidator,
  aiConnectionCreateValidator,
  aiConnectionUpdateValidator,
  aiDraftModelsValidator,
} from '#validators/common'

/** Configuration of AI model providers and the in-app assistant chat. */
export default class AiController {
  definitions(ctx: HttpContext) {
    ctx.permissions.require('settings:manage')
    return presentAiDefinitions()
  }

  async index(ctx: HttpContext) {
    ctx.permissions.require('settings:manage')
    return (await connections.list(ctx.principal!.workspaceId)).map(presentAiConnection)
  }

  async store(ctx: HttpContext) {
    ctx.permissions.requireAdmin('settings:manage')
    const data = await ctx.request.validateUsing(aiConnectionCreateValidator)
    const c = await connections.create(ctx.principal!.workspaceId, data)
    await connections.test(c)
    await auditFromContext(
      ctx,
      'ai_provider.create',
      { type: 'ai_provider_connection', id: c.id },
      { providerKey: c.providerKey }
    )
    return ctx.response.created(presentAiConnection(c))
  }

  async update(ctx: HttpContext) {
    ctx.permissions.requireAdmin('settings:manage')
    const c = await connections.find(ctx.principal!.workspaceId, ctx.params.id)
    const data = await ctx.request.validateUsing(aiConnectionUpdateValidator)
    await connections.update(c, data)
    if (data.apiKey || data.baseUrl !== undefined) await connections.test(c)
    await auditFromContext(
      ctx,
      'ai_provider.update',
      { type: 'ai_provider_connection', id: c.id },
      { fields: Object.keys(data).filter((k) => k !== 'apiKey') }
    )
    return presentAiConnection(c)
  }

  async destroy(ctx: HttpContext) {
    ctx.permissions.requireAdmin('settings:manage')
    const c = await connections.find(ctx.principal!.workspaceId, ctx.params.id)
    await c.delete()
    await auditFromContext(ctx, 'ai_provider.delete', { type: 'ai_provider_connection', id: c.id })
    return ctx.response.noContent()
  }

  async test(ctx: HttpContext) {
    ctx.permissions.requireAdmin('settings:manage')
    const c = await connections.find(ctx.principal!.workspaceId, ctx.params.id)
    return connections.test(c)
  }

  async activate(ctx: HttpContext) {
    ctx.permissions.requireAdmin('settings:manage')
    const c = await connections.find(ctx.principal!.workspaceId, ctx.params.id)
    await connections.activate(c)
    await auditFromContext(ctx, 'ai_provider.activate', {
      type: 'ai_provider_connection',
      id: c.id,
    })
    return presentAiConnection(c)
  }

  /** Models of a saved connection, for the settings page. */
  async providerModels(ctx: HttpContext) {
    ctx.permissions.require('settings:manage')
    const c = await connections.find(ctx.principal!.workspaceId, ctx.params.id)
    return modelsFor(c, ctx.request.input('refresh') === 'true')
  }

  /** Models of the active connection, for the model picker of any member. */
  async activeModels(ctx: HttpContext) {
    const c = await connections.active(ctx.principal!.workspaceId)
    if (!c) throw new ApiError('ai_provider_not_configured', 409)
    return modelsFor(c, ctx.request.input('refresh') === 'true')
  }

  /** Models for a configuration that is not saved yet, so the setup form never needs free text. */
  async draftModels(ctx: HttpContext) {
    ctx.permissions.requireAdmin('settings:manage')
    const data = await ctx.request.validateUsing(aiDraftModelsValidator)
    const existing = data.connectionId
      ? await connections.find(ctx.principal!.workspaceId, data.connectionId)
      : undefined
    return listModels(await draftEndpoint(data, existing))
  }

  async status(ctx: HttpContext) {
    const status = await connections.status(ctx.principal!.workspaceId)
    return {
      ...status,
      canManage: ctx.permissions.has('settings:manage'),
      canChat: ctx.principal!.type === 'user',
    }
  }

  async conversations(ctx: HttpContext) {
    const user = this.requireUser(ctx)
    const rows = await AiConversation.query()
      .where('workspaceId', ctx.principal!.workspaceId)
      .where('userId', user)
      .orderBy('updatedAt', 'desc')
      .limit(50)
    return rows.map((c) => ({
      id: c.id,
      title: c.title,
      model: c.model,
      pending: Boolean(c.pending),
      updatedAt: c.updatedAt.toISO(),
    }))
  }

  async conversation(ctx: HttpContext) {
    const user = this.requireUser(ctx)
    const c = await AiConversation.query()
      .where('id', ctx.params.id)
      .where('workspaceId', ctx.principal!.workspaceId)
      .where('userId', user)
      .first()
    if (!c) throw ApiError.notFound('ai_conversation')
    const messages = await AiMessage.query().where('conversationId', c.id).orderBy('seq', 'asc')
    return {
      id: c.id,
      title: c.title,
      model: c.model,
      pending: c.pending,
      messages: messages.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.role === 'tool' ? '' : m.content,
        toolCalls: m.toolCalls,
        toolCallId: m.toolCallId,
        toolName: m.toolName,
        isError: m.isError,
        createdAt: m.createdAt.toISO(),
      })),
    }
  }

  async destroyConversation(ctx: HttpContext) {
    const user = this.requireUser(ctx)
    await AiConversation.query()
      .where('id', ctx.params.id)
      .where('workspaceId', ctx.principal!.workspaceId)
      .where('userId', user)
      .delete()
    return ctx.response.noContent()
  }

  /** Streams one assistant turn as server-sent events. */
  async chat(ctx: HttpContext) {
    const userId = this.requireUser(ctx)
    const input = await ctx.request.validateUsing(aiChatValidator)
    const user = await User.findOrFail(userId)
    const member = await WorkspaceMember.query()
      .where('workspaceId', ctx.principal!.workspaceId)
      .where('userId', userId)
      .firstOrFail()

    const res = ctx.response.response
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      'x-accel-buffering': 'no',
      'connection': 'keep-alive',
    })
    const controller = new AbortController()
    ctx.request.request.on('close', () => controller.abort())
    const emit = (event: AssistantEvent) => {
      if (!res.writableEnded) res.write(`data: ${JSON.stringify(event)}\n\n`)
    }
    try {
      await assistant.run({
        principal: ctx.principal!,
        user,
        role: member.role,
        input,
        emit,
        signal: controller.signal,
      })
    } catch (error) {
      if (!controller.signal.aborted) {
        const code = error instanceof ApiError ? error.code : 'ai_provider_error'
        const params =
          error instanceof ApiError
            ? error.params
            : { message: error instanceof Error ? error.message : String(error) }
        emit({ type: 'error', code, message: ctx.i18n.t(`errors.${code}`, params) })
      }
    } finally {
      res.end()
    }
  }

  /** The assistant is personal: it needs a signed-in user, not an API token. */
  private requireUser(ctx: HttpContext): string {
    const p = ctx.principal!
    if (p.type !== 'user' || !p.userId) throw new ApiError('ai_user_required', 403)
    return p.userId
  }
}
