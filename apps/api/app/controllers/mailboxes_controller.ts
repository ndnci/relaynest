import type { HttpContext } from '@adonisjs/core/http'
import Mailbox from '#models/mailbox'
import Message from '#models/message'
import StorageObject from '#models/storage_object'
import mailboxes, { presentMailbox } from '#services/mailboxes_service'
import storage from '#services/storage_service'
import { enqueue } from '#services/queue'
import { findInWorkspace } from '#services/scoped'
import { auditFromContext } from '#services/audit'
import { ApiError } from '#services/api_error'
import { mailboxCreateValidator, mailboxUpdateValidator } from '#validators/common'

export default class MailboxesController {
  async #find(ctx: HttpContext) {
    const mailbox = await findInWorkspace(
      Mailbox,
      ctx.params.id,
      ctx.principal!.workspaceId,
      'mailbox'
    )
    if (!ctx.permissions.canAccessMailbox(mailbox.id)) throw ApiError.notFound('mailbox')
    return mailbox
  }

  async index(ctx: HttpContext) {
    ctx.permissions.require('mailboxes:read')
    const query = Mailbox.query().where('workspaceId', ctx.principal!.workspaceId).orderBy('name')
    if (ctx.principal!.mailboxIds) query.whereIn('id', [...ctx.principal!.mailboxIds])
    return Promise.all((await query).map(presentMailbox))
  }

  async show(ctx: HttpContext) {
    ctx.permissions.require('mailboxes:read')
    return presentMailbox(await this.#find(ctx))
  }

  async store(ctx: HttpContext) {
    ctx.permissions.requireAdmin('mailboxes:write')
    const data = await ctx.request.validateUsing(mailboxCreateValidator)
    const mailbox = await mailboxes.create(ctx.principal!.workspaceId, data)
    await auditFromContext(
      ctx,
      'mailbox.create',
      { type: 'mailbox', id: mailbox.id },
      { name: mailbox.name, backend: mailbox.backend }
    )
    return ctx.response.created(await presentMailbox(mailbox))
  }

  async update(ctx: HttpContext) {
    ctx.permissions.requireAdmin('mailboxes:write')
    const mailbox = await this.#find(ctx)
    const data = await ctx.request.validateUsing(mailboxUpdateValidator)
    mailbox.merge({
      name: data.name ?? mailbox.name,
      description: data.description !== undefined ? data.description : mailbox.description,
    })
    await mailbox.save()
    await auditFromContext(ctx, 'mailbox.update', { type: 'mailbox', id: mailbox.id })
    return presentMailbox(mailbox)
  }

  async destroy(ctx: HttpContext) {
    ctx.permissions.requireAdmin('mailboxes:write')
    const mailbox = await this.#find(ctx)
    if (ctx.request.input('deprovision') === 'true') await mailboxes.deprovision(mailbox)
    await mailbox.delete()
    await auditFromContext(
      ctx,
      'mailbox.delete',
      { type: 'mailbox', id: mailbox.id },
      { name: mailbox.name }
    )
    return ctx.response.noContent()
  }

  /** Creates the real mailbox on the mailbox server and returns genuine IMAP credentials once. */
  async provision(ctx: HttpContext) {
    ctx.permissions.requireAdmin('mailboxes:write')
    const mailbox = await this.#find(ctx)
    const result = await mailboxes.provision(mailbox)
    await auditFromContext(ctx, 'mailbox.provision', { type: 'mailbox', id: mailbox.id })
    return result
  }

  async rotateImapPassword(ctx: HttpContext) {
    ctx.permissions.requireAdmin('mailboxes:write')
    const mailbox = await this.#find(ctx)
    const result = await mailboxes.rotateImapPassword(mailbox)
    await auditFromContext(ctx, 'mailbox.imap.rotate', { type: 'mailbox', id: mailbox.id })
    return result
  }

  async syncAliases(ctx: HttpContext) {
    ctx.permissions.requireAdmin('mailboxes:write')
    const mailbox = await this.#find(ctx)
    await mailboxes.syncAliases(mailbox)
    return ctx.response.noContent()
  }

  async sync(ctx: HttpContext) {
    ctx.permissions.requireAdmin('mailboxes:write')
    const mailbox = await this.#find(ctx)
    const queued = await enqueue(
      'maintenance',
      'imap-sync',
      { mailboxId: mailbox.id },
      { jobId: `imap-${mailbox.id}-${Date.now()}` }
    )
    if (!queued) return mailboxes.sync(mailbox)
    return { queued: true }
  }

  /** Exports the mailbox as an mbox file built from the original raw messages. */
  async export(ctx: HttpContext) {
    ctx.permissions.require('messages:read')
    const mailbox = await this.#find(ctx)
    const messages = await Message.query()
      .where('mailboxId', mailbox.id)
      .whereNull('deletedAt')
      .whereNotNull('rawObjectId')
      .orderBy('createdAt')
      .limit(5000)
    ctx.response.header('content-type', 'application/mbox')
    ctx.response.header(
      'content-disposition',
      `attachment; filename="${mailbox.name.replace(/[^\w.-]/g, '_')}.mbox"`
    )
    const chunks: Buffer[] = []
    for (const m of messages) {
      const object = await StorageObject.find(m.rawObjectId!)
      if (!object || object.deletedAt) continue
      const raw = (await storage.read(object))
        .toString('latin1')
        .replace(/\r\n/g, '\n')
        .replace(/^(>*From )/gm, '>$1')
      const date = (m.receivedAt ?? m.createdAt).toJSDate().toUTCString()
      chunks.push(
        Buffer.from(`From ${m.fromAddress ?? 'MAILER-DAEMON'} ${date}\n${raw}\n\n`, 'latin1')
      )
    }
    await auditFromContext(
      ctx,
      'mailbox.export',
      { type: 'mailbox', id: mailbox.id },
      { count: chunks.length }
    )
    return ctx.response.send(Buffer.concat(chunks))
  }
}
