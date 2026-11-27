import type { HttpContext } from '@adonisjs/core/http'
import smtp from '#services/smtp_credentials_service'
import outbound from '#services/outbound_service'
import { audit } from '#services/audit'
import { smtpInternalAuthValidator, smtpInternalSubmitValidator } from '#validators/common'

/** Endpoints used by the SMTP gateway; protected by the internal token middleware. */
export default class InternalController {
  async smtpAuthenticate(ctx: HttpContext) {
    const data = await ctx.request.validateUsing(smtpInternalAuthValidator)
    const result = await smtp.authenticate(data.username, data.password, data.ip ?? null)
    if (!result)
      return ctx.response.unauthorized({
        errors: [
          { code: 'invalid_credentials', message: ctx.i18n.t('errors.invalid_credentials') },
        ],
      })
    return result
  }

  async smtpSubmit(ctx: HttpContext) {
    const data = await ctx.request.validateUsing(smtpInternalSubmitValidator)
    const message = await outbound.queueFromGateway({
      credentialId: data.credentialId,
      envelopeFrom: data.envelopeFrom,
      envelopeRecipients: data.envelopeRecipients,
      rawMime: Buffer.from(data.rawBase64, 'base64'),
    })
    await audit({
      workspaceId: message.workspaceId,
      action: 'smtp.submit',
      targetType: 'message',
      targetId: message.id,
      actorLabel: `smtp:${data.credentialId}`,
      principal: {
        type: 'smtp_credential',
        id: data.credentialId,
        workspaceId: message.workspaceId,
        scopes: new Set(),
        identityIds: null,
        mailboxIds: null,
      },
    })
    return ctx.response.accepted({
      messageId: message.id,
      messageIdHeader: message.messageIdHeader,
    })
  }
}
