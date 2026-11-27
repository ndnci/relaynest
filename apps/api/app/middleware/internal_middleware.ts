import env from '#start/env'
import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import { safeEqual } from '@relaynest/core'
import { ApiError } from '#services/api_error'

/** Protects /api/internal/* (SMTP gateway → API) with the shared internal token. */
export default class InternalMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    const header = ctx.request.header('x-relaynest-internal-token') ?? ''
    if (!header || !safeEqual(header, env.get('INTERNAL_API_TOKEN').release()))
      throw new ApiError('unauthenticated', 401)
    return next()
  }
}
