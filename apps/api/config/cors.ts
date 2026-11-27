import env from '#start/env'
import { defineConfig } from '@adonisjs/cors'

const origins = (env.get('CORS_ORIGINS') ?? '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean)

/**
 * Strict CORS: the web app talks to the API through its same-origin proxy, so
 * no cross-origin access is allowed unless origins are explicitly configured.
 */
const corsConfig = defineConfig({
  enabled: true,
  origin: origins.length > 0 ? origins : false,
  methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
  headers: true,
  exposeHeaders: ['x-request-id'],
  credentials: true,
  maxAge: 90,
})

export default corsConfig
