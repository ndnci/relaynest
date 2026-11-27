import type { HttpContext } from '@adonisjs/core/http'
import messages, { presentSummary } from '#services/messages_service'
import outbound from '#services/outbound_service'
import Workspace from '#models/workspace'
import { auditFromContext } from '#services/audit'
import {
  forwardValidator,
  messageUpdateValidator,
  replyValidator,
  sendValidator,
} from '#validators/common'

const bool = (v: unknown) =>
  v === undefined || v === null || v === '' ? undefined : v === true || v === 'true' || v === '1'

export default class MessagesController {
  async index(ctx: HttpContext) {
    const q = ctx.request.qs()
    return messages.list(ctx.principal!, {
      mailboxId: q.mailboxId,
      identityId: q.identityId,
      direction: q.direction,
      status: q.status,
      q: q.q,
      from: q.from,
      dateFrom: q.dateFrom,
      dateTo: q.dateTo,
      unread: bool(q.unread),
      archived: bool(q.archived),
      threadId: q.threadId,
      page: Number(q.page ?? 1) || 1,
      perPage: Number(q.perPage ?? 25) || 25,
    })
  }

  async show(ctx: HttpContext) {
    const workspace = await Workspace.findOrFail(ctx.principal!.workspaceId)
    const allowRemoteImages =
      bool(ctx.request.input('remoteImages')) ??
      workspace.settings.allowRemoteImagesByDefault ??
      false
    return messages.detail(ctx.principal!, ctx.params.id, {
      allowRemoteImages,
      attachmentUrl: (id) => `/api/v1/attachments/${id}/download?inline=1`,
    })
  }

  async raw(ctx: HttpContext) {
    const { message, body } = await messages.raw(ctx.principal!, ctx.params.id)
    ctx.response.header('content-type', 'message/rfc822')
    ctx.response.header('content-disposition', `attachment; filename="${message.id}.eml"`)
    return ctx.response.send(body)
  }

  async update(ctx: HttpContext) {
    const data = await ctx.request.validateUsing(messageUpdateValidator)
    const message = await messages.update(ctx.principal!, ctx.params.id, data)
    return presentSummary(message)
  }

  async destroy(ctx: HttpContext) {
    const message = await messages.remove(ctx.principal!, ctx.params.id)
    await auditFromContext(ctx, 'message.delete', { type: 'message', id: message.id })
    return ctx.response.noContent()
  }

  async thread(ctx: HttpContext) {
    return messages.thread(ctx.principal!, ctx.params.id)
  }

  async send(ctx: HttpContext) {
    const data = await ctx.request.validateUsing(sendValidator)
    const message = await outbound.send(ctx.principal!, {
      ...data,
      idempotencyKey: ctx.request.header('idempotency-key') ?? null,
    })
    await auditFromContext(
      ctx,
      'message.send',
      { type: 'message', id: message.id },
      { recipients: data.to.length + (data.cc?.length ?? 0) + (data.bcc?.length ?? 0) }
    )
    return ctx.response.accepted(presentSummary(message))
  }

  async reply(ctx: HttpContext) {
    const original = await messages.findAuthorized(ctx.principal!, ctx.params.id)
    const data = await ctx.request.validateUsing(replyValidator)
    const message = await outbound.reply(ctx.principal!, original, data)
    await auditFromContext(
      ctx,
      'message.reply',
      { type: 'message', id: message.id },
      { inReplyTo: original.id }
    )
    return ctx.response.accepted(presentSummary(message))
  }

  async forward(ctx: HttpContext) {
    const original = await messages.findAuthorized(ctx.principal!, ctx.params.id)
    const data = await ctx.request.validateUsing(forwardValidator)
    const message = await outbound.forward(ctx.principal!, original, data)
    await auditFromContext(
      ctx,
      'message.forward',
      { type: 'message', id: message.id },
      { original: original.id }
    )
    return ctx.response.accepted(presentSummary(message))
  }

  /** Authorized attachment download; inline only for safe image types. */
  async attachment(ctx: HttpContext) {
    const { attachment, body } = await messages.attachment(ctx.principal!, ctx.params.id)
    const safeInline =
      ctx.request.input('inline') && /^image\/(png|jpe?g|gif|webp)$/i.test(attachment.contentType)
    ctx.response.header(
      'content-type',
      safeInline ? attachment.contentType : 'application/octet-stream'
    )
    ctx.response.header(
      'content-disposition',
      `${safeInline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(attachment.filename)}`
    )
    ctx.response.header('x-content-type-options', 'nosniff')
    ctx.response.header('content-security-policy', "default-src 'none'; sandbox")
    ctx.response.header('cache-control', 'private, max-age=300')
    return ctx.response.send(body)
  }
}
