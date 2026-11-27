import type { HttpContext } from '@adonisjs/core/http'
import EmailIdentity from '#models/email_identity'
import SmtpCredential from '#models/smtp_credential'
import smtp, { gatewayEndpoint, presentCredential } from '#services/smtp_credentials_service'
import { findInWorkspace } from '#services/scoped'
import { auditFromContext } from '#services/audit'
import { ApiError } from '#services/api_error'
import { smtpCreateValidator, smtpTestValidator } from '#validators/common'

export default class SmtpCredentialsController {
  async #find(ctx: HttpContext) {
    const credential = await findInWorkspace(
      SmtpCredential,
      ctx.params.id,
      ctx.principal!.workspaceId,
      'smtp_credential'
    )
    if (!ctx.permissions.canAccessIdentity(credential.identityId))
      throw ApiError.notFound('smtp_credential')
    return credential
  }

  async index(ctx: HttpContext) {
    ctx.permissions.require('smtp:read')
    const query = SmtpCredential.query()
      .where('workspaceId', ctx.principal!.workspaceId)
      .orderBy('createdAt', 'desc')
    if (ctx.principal!.identityIds) query.whereIn('identityId', [...ctx.principal!.identityIds])
    if (ctx.request.input('identityId')) query.where('identityId', ctx.request.input('identityId'))
    return { gateway: gatewayEndpoint(), credentials: (await query).map(presentCredential) }
  }

  async show(ctx: HttpContext) {
    ctx.permissions.require('smtp:read')
    return presentCredential(await this.#find(ctx))
  }

  /** Creates a credential and returns the password exactly once. */
  async store(ctx: HttpContext) {
    ctx.permissions.require('smtp:manage')
    const data = await ctx.request.validateUsing(smtpCreateValidator)
    const identity = await findInWorkspace(
      EmailIdentity,
      data.identityId,
      ctx.principal!.workspaceId,
      'identity'
    )
    if (!ctx.permissions.canAccessIdentity(identity.id)) throw ApiError.notFound('identity')
    const result =
      data.type === 'gateway'
        ? await smtp.createGateway(identity, data)
        : await smtp.createNative(identity, data)
    await auditFromContext(
      ctx,
      'smtp.create',
      { type: 'smtp_credential', id: result.credential.id },
      { type: data.type, identity: identity.address }
    )
    return ctx.response.created({
      credential: presentCredential(result.credential),
      password: result.password,
    })
  }

  async rotate(ctx: HttpContext) {
    ctx.permissions.require('smtp:manage')
    const credential = await this.#find(ctx)
    const result = await smtp.rotate(credential)
    await auditFromContext(ctx, 'smtp.rotate', { type: 'smtp_credential', id: credential.id })
    return { credential: presentCredential(result.credential), password: result.password }
  }

  async revoke(ctx: HttpContext) {
    ctx.permissions.require('smtp:manage')
    const credential = await this.#find(ctx)
    await smtp.revoke(credential)
    await auditFromContext(ctx, 'smtp.revoke', { type: 'smtp_credential', id: credential.id })
    return presentCredential(credential)
  }

  /** Performs a real SMTP AUTH handshake with the supplied password. */
  async test(ctx: HttpContext) {
    ctx.permissions.require('smtp:read')
    const credential = await this.#find(ctx)
    if (credential.status !== 'active') throw new ApiError('smtp_credential_revoked', 409)
    const { password } = await ctx.request.validateUsing(smtpTestValidator)
    const result = await smtp.testLogin(credential, password)
    await auditFromContext(
      ctx,
      'smtp.test',
      { type: 'smtp_credential', id: credential.id },
      { ok: result.ok }
    )
    return result
  }
}
