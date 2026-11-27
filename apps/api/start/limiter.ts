/*
|--------------------------------------------------------------------------
| Rate limiters
|--------------------------------------------------------------------------
*/
import limiter from '@adonisjs/limiter/services/main'

/** Login and setup attempts per IP. */
export const authThrottle = limiter.define('auth', (ctx) =>
  limiter
    .allowRequests(10)
    .every('1 minute')
    .usingKey(`auth_${ctx.request.ip()}`)
    .blockFor('5 minutes')
)

/** General API usage per principal (or IP for anonymous calls). */
export const apiThrottle = limiter.define('api', (ctx) => {
  const key = ctx.principal?.id ?? ctx.request.ip()
  return limiter.allowRequests(600).every('1 minute').usingKey(`api_${key}`)
})

/** Sending throughput per principal. */
export const sendThrottle = limiter.define('send', (ctx) =>
  limiter
    .allowRequests(120)
    .every('1 minute')
    .usingKey(`send_${ctx.principal?.id ?? ctx.request.ip()}`)
)

/** Public webhooks per endpoint. */
export const webhookThrottle = limiter.define('webhook', (ctx) =>
  limiter
    .allowRequests(1200)
    .every('1 minute')
    .usingKey(`webhook_${ctx.params.endpointId ?? ctx.request.ip()}`)
)
