import type { HttpContext } from '@adonisjs/core/http'
import EmailIdentity from '#models/email_identity'
import EmailAlias from '#models/email_alias'
import MailboxRoutingRule from '#models/mailbox_routing_rule'
import SmtpCredential from '#models/smtp_credential'
import identities, { parseAliasExpiry } from '#services/identities_service'
import { findInWorkspace } from '#services/scoped'
import { ApiError } from '#services/api_error'
import { auditFromContext } from '#services/audit'
import {
  aliasCreateValidator,
  aliasUpdateValidator,
  identityCreateValidator,
  identityUpdateValidator,
  ruleValidator,
} from '#validators/common'

export function presentIdentity(i: EmailIdentity, extra: Record<string, unknown> = {}) {
  return {
    id: i.id,
    address: i.address,
    displayName: i.displayName,
    mode: i.mode,
    canSend: i.canSend,
    canReceive: i.canReceive,
    domainId: i.domainId,
    mailboxId: i.mailboxId,
    sendingProviderId: i.sendingProviderId,
    createdAt: i.createdAt.toISO(),
    ...extra,
  }
}

export function presentAlias(a: EmailAlias) {
  return {
    id: a.id,
    address: a.address,
    domainId: a.domainId,
    identityId: a.identityId,
    mailboxId: a.mailboxId,
    forwardTo: a.forwardTo,
    enabled: a.enabled,
    expiresAt: a.expiresAt?.toUTC().toISO() ?? null,
    createdAt: a.createdAt.toISO(),
  }
}

export default class IdentitiesController {
  async index(ctx: HttpContext) {
    ctx.permissions.require('identities:read')
    const query = EmailIdentity.query()
      .where('workspaceId', ctx.principal!.workspaceId)
      .orderBy('address')
    if (ctx.principal!.identityIds) query.whereIn('id', [...ctx.principal!.identityIds])
    if (ctx.request.input('domainId')) query.where('domainId', ctx.request.input('domainId'))
    const rows = await query
    const aliases = await EmailAlias.query().whereIn(
      'identityId',
      rows.map((r) => r.id).concat(['00000000-0000-0000-0000-000000000000'])
    )
    const creds = await SmtpCredential.query()
      .whereIn('identityId', rows.map((r) => r.id).concat(['00000000-0000-0000-0000-000000000000']))
      .where('status', 'active')
    return rows.map((r) =>
      presentIdentity(r, {
        aliases: aliases.filter((a) => a.identityId === r.id).map(presentAlias),
        activeSmtpCredentials: creds.filter((c) => c.identityId === r.id).length,
      })
    )
  }

  async show(ctx: HttpContext) {
    ctx.permissions.require('identities:read')
    const identity = await findInWorkspace(
      EmailIdentity,
      ctx.params.id,
      ctx.principal!.workspaceId,
      'identity'
    )
    if (!ctx.permissions.canAccessIdentity(identity.id))
      throw new ApiError('not_found', 404, { resource: 'identity' })
    const aliases = await EmailAlias.query().where('identityId', identity.id)
    return presentIdentity(identity, { aliases: aliases.map(presentAlias) })
  }

  async store(ctx: HttpContext) {
    ctx.permissions.requireAdmin('identities:write')
    const data = await ctx.request.validateUsing(identityCreateValidator)
    const identity = await identities.create(ctx.principal!.workspaceId, data)
    await auditFromContext(
      ctx,
      'identity.create',
      { type: 'identity', id: identity.id },
      { address: identity.address, mode: identity.mode }
    )
    return ctx.response.created(presentIdentity(identity))
  }

  async update(ctx: HttpContext) {
    ctx.permissions.requireAdmin('identities:write')
    const identity = await findInWorkspace(
      EmailIdentity,
      ctx.params.id,
      ctx.principal!.workspaceId,
      'identity'
    )
    const data = await ctx.request.validateUsing(identityUpdateValidator)
    await identities.update(identity, data)
    await auditFromContext(ctx, 'identity.update', { type: 'identity', id: identity.id }, data)
    return presentIdentity(identity)
  }

  async destroy(ctx: HttpContext) {
    ctx.permissions.requireAdmin('identities:write')
    const identity = await findInWorkspace(
      EmailIdentity,
      ctx.params.id,
      ctx.principal!.workspaceId,
      'identity'
    )
    const native = await SmtpCredential.query()
      .where({ identityId: identity.id, type: 'native', status: 'active' })
      .first()
    if (native)
      return ctx.response.conflict({
        errors: [
          {
            code: 'identity_has_native_credentials',
            message: ctx.i18n.t('errors.identity_has_native_credentials'),
          },
        ],
      })
    await identity.delete()
    await auditFromContext(
      ctx,
      'identity.delete',
      { type: 'identity', id: identity.id },
      { address: identity.address }
    )
    return ctx.response.noContent()
  }

  async aliases(ctx: HttpContext) {
    ctx.permissions.require('identities:read')
    const rows = await EmailAlias.query()
      .where('workspaceId', ctx.principal!.workspaceId)
      .orderBy('address')
    return rows.map(presentAlias)
  }

  async storeAlias(ctx: HttpContext) {
    ctx.permissions.requireAdmin('identities:write')
    const data = await ctx.request.validateUsing(aliasCreateValidator)
    const alias = await identities.createAlias(ctx.principal!.workspaceId, data)
    await auditFromContext(
      ctx,
      'alias.create',
      { type: 'alias', id: alias.id },
      { address: alias.address, expiresAt: alias.expiresAt?.toUTC().toISO() ?? null }
    )
    return ctx.response.created(presentAlias(alias))
  }

  async updateAlias(ctx: HttpContext) {
    ctx.permissions.requireAdmin('identities:write')
    const alias = await findInWorkspace(
      EmailAlias,
      ctx.params.id,
      ctx.principal!.workspaceId,
      'alias'
    )
    const data = await ctx.request.validateUsing(aliasUpdateValidator)
    const expiresAt = parseAliasExpiry(data.expiresAt)
    alias.merge({
      identityId: data.identityId !== undefined ? data.identityId : alias.identityId,
      mailboxId: data.mailboxId !== undefined ? data.mailboxId : alias.mailboxId,
      forwardTo: data.forwardTo ?? alias.forwardTo,
      enabled: data.enabled ?? alias.enabled,
      expiresAt: expiresAt !== undefined ? expiresAt : alias.expiresAt,
    })
    await alias.save()
    await auditFromContext(ctx, 'alias.update', { type: 'alias', id: alias.id })
    return presentAlias(alias)
  }

  async destroyAlias(ctx: HttpContext) {
    ctx.permissions.requireAdmin('identities:write')
    const alias = await findInWorkspace(
      EmailAlias,
      ctx.params.id,
      ctx.principal!.workspaceId,
      'alias'
    )
    await alias.delete()
    await auditFromContext(
      ctx,
      'alias.delete',
      { type: 'alias', id: alias.id },
      { address: alias.address }
    )
    return ctx.response.noContent()
  }

  async rules(ctx: HttpContext) {
    ctx.permissions.require('mailboxes:read')
    const rows = await MailboxRoutingRule.query()
      .where('workspaceId', ctx.principal!.workspaceId)
      .orderBy('priority')
    return rows.map((r) => r.serialize())
  }

  async storeRule(ctx: HttpContext) {
    ctx.permissions.requireAdmin('mailboxes:write')
    const data = await ctx.request.validateUsing(ruleValidator)
    const rule = await identities.createRule(ctx.principal!.workspaceId, data)
    await auditFromContext(ctx, 'routing_rule.create', { type: 'routing_rule', id: rule.id })
    return ctx.response.created(rule.serialize())
  }

  async destroyRule(ctx: HttpContext) {
    ctx.permissions.requireAdmin('mailboxes:write')
    const rule = await findInWorkspace(
      MailboxRoutingRule,
      ctx.params.id,
      ctx.principal!.workspaceId,
      'routing_rule'
    )
    await rule.delete()
    await auditFromContext(ctx, 'routing_rule.delete', { type: 'routing_rule', id: rule.id })
    return ctx.response.noContent()
  }
}
