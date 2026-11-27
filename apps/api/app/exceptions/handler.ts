import app from '@adonisjs/core/services/app'
import i18nManager from '@adonisjs/i18n/services/main'
import { errors as vineErrors } from '@vinejs/vine'
import { errors as authErrors } from '@adonisjs/auth'
import { errors as limiterErrors } from '@adonisjs/limiter'
import { errors as lucidErrors } from '@adonisjs/lucid'
import { type HttpContext, ExceptionHandler } from '@adonisjs/core/http'
import { AuthorizationError, SsrfBlockedError } from '@relaynest/core'
import { ProviderError, WebhookVerificationError } from '@relaynest/provider-contracts'
import { ApiError } from '#services/api_error'

/**
 * Maps domain errors to HTTP responses with stable codes and translated
 * messages: `{ errors: [{ code, message, field? }] }`.
 */
export default class HttpExceptionHandler extends ExceptionHandler {
  protected debug = !app.inProduction
  protected renderStatusPages = false

  #t(ctx: HttpContext, key: string, params: Record<string, unknown> = {}, fallback?: string) {
    const i18n = ctx.i18n ?? i18nManager.locale(i18nManager.defaultLocale)
    const message = i18n.t(`errors.${key}`, params)
    return message.startsWith('translation missing') ? (fallback ?? key) : message
  }

  async handle(error: unknown, ctx: HttpContext) {
    const send = (
      status: number,
      code: string,
      params: Record<string, unknown> = {},
      extra: Record<string, unknown> = {},
      fallback?: string
    ) =>
      ctx.response
        .status(status)
        .send({ errors: [{ code, message: this.#t(ctx, code, params, fallback), ...extra }] })

    if (error instanceof ApiError)
      return send(
        error.status,
        error.code,
        error.params,
        error.details ? { details: error.details } : {}
      )
    if (error instanceof AuthorizationError) return send(403, error.code, {}, {}, error.message)
    if (error instanceof WebhookVerificationError)
      return send(401, 'webhook_signature_invalid', {}, {}, error.message)
    if (error instanceof SsrfBlockedError)
      return send(422, 'provider_target_blocked', { reason: error.message })
    if (error instanceof ProviderError) {
      const status =
        error.code === 'invalid_request' ||
        error.code === 'invalid_config' ||
        error.code === 'unsupported'
          ? 422
          : error.code === 'not_found'
            ? 404
            : 502
      const key =
        error.code === 'not_found'
          ? 'provider_not_found_remote'
          : error.code === 'unknown'
            ? 'provider_unknown_error'
            : `provider_${error.code}`
      return send(
        status,
        key,
        { provider: error.providerKey, detail: error.message },
        { provider: error.providerKey, detail: error.message }
      )
    }
    if (error instanceof vineErrors.E_VALIDATION_ERROR) {
      const messages = error.messages as Array<{ field: string; message: string; rule: string }>
      return ctx.response.status(422).send({
        errors: messages.map((m) => ({
          code: 'validation_failed',
          field: m.field,
          rule: m.rule,
          message: m.message,
        })),
      })
    }
    if (error instanceof authErrors.E_INVALID_CREDENTIALS) return send(400, 'invalid_credentials')
    if (error instanceof authErrors.E_UNAUTHORIZED_ACCESS) return send(401, 'unauthenticated')
    if (error instanceof limiterErrors.E_TOO_MANY_REQUESTS) {
      const headers = error.getDefaultHeaders()
      for (const [k, v] of Object.entries(headers)) ctx.response.header(k, v)
      return send(429, 'rate_limited')
    }
    if (error instanceof lucidErrors.E_ROW_NOT_FOUND)
      return send(404, 'not_found', { resource: 'resource' })
    const status = (error as { status?: number }).status
    if (status === 404) return send(404, 'route_not_found')
    if ((error as { code?: string }).code === 'E_BAD_CSRF_TOKEN') return send(403, 'csrf_invalid')
    if (status && status < 500)
      return send(status, 'request_invalid', {}, {}, (error as Error).message)
    return super.handle(error, ctx)
  }

  /** Expected client errors are not reported as server errors. */
  async report(error: unknown, ctx: HttpContext) {
    if (error instanceof ApiError && error.status < 500) return
    if (
      error instanceof AuthorizationError ||
      error instanceof WebhookVerificationError ||
      error instanceof SsrfBlockedError
    )
      return
    if (error instanceof ProviderError && error.code !== 'unknown' && error.code !== 'network')
      return
    return super.report(error, ctx)
  }
}
