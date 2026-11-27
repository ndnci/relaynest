import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import redis from '@adonisjs/redis/services/main'

export default class HealthController {
  async live({ response }: HttpContext) {
    return response.ok({ status: 'ok' })
  }

  /** Readiness: PostgreSQL and Redis must answer. */
  async ready({ response }: HttpContext) {
    const checks: Record<string, { ok: boolean; message?: string }> = {}
    try {
      await db.rawQuery('select 1')
      checks.database = { ok: true }
    } catch (error) {
      checks.database = { ok: false, message: (error as Error).message }
    }
    try {
      await redis.ping()
      checks.redis = { ok: true }
    } catch (error) {
      checks.redis = { ok: false, message: (error as Error).message }
    }
    const ok = Object.values(checks).every((c) => c.ok)
    return response.status(ok ? 200 : 503).send({ status: ok ? 'ok' : 'degraded', checks })
  }
}
