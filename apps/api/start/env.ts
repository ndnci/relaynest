/*
|--------------------------------------------------------------------------
| Environment variables
|--------------------------------------------------------------------------
| Every variable is documented in /.env.example and docs/configuration.md.
*/
import { Env } from '@adonisjs/core/env'

export default await Env.create(new URL('../', import.meta.url), {
  NODE_ENV: Env.schema.enum(['development', 'production', 'test'] as const),
  PORT: Env.schema.number(),
  HOST: Env.schema.string({ format: 'host' }),
  LOG_LEVEL: Env.schema.enum([
    'fatal',
    'error',
    'warn',
    'info',
    'debug',
    'trace',
    'silent',
  ] as const),
  APP_NAME: Env.schema.string.optional(),

  APP_KEY: Env.schema.secret(),
  APP_URL: Env.schema.string({ format: 'url', tld: false }),
  /** Public base URL of the web app (also used for webhooks: <PUBLIC_URL>/api/webhooks/...). */
  PUBLIC_URL: Env.schema.string({ format: 'url', tld: false }),
  /** Comma-separated list of allowed browser origins for CORS (the web app). */
  CORS_ORIGINS: Env.schema.string.optional(),
  TRUST_PROXY: Env.schema.boolean.optional(),

  /** 32-byte master key (base64 or hex) used for envelope encryption of secrets. */
  RELAYNEST_MASTER_KEY: Env.schema.secret(),
  /** Optional comma-separated `id:key` list of previous master keys still allowed for decryption. */
  RELAYNEST_PREVIOUS_MASTER_KEYS: Env.schema.secret.optional(),
  RELAYNEST_MASTER_KEY_ID: Env.schema.string.optional(),

  /** Shared secret used by the SMTP gateway and MCP server to call internal endpoints. */
  INTERNAL_API_TOKEN: Env.schema.secret(),

  SESSION_DRIVER: Env.schema.enum(['cookie', 'memory', 'redis'] as const),

  DB_HOST: Env.schema.string({ format: 'host' }),
  DB_PORT: Env.schema.number(),
  DB_USER: Env.schema.string(),
  DB_PASSWORD: Env.schema.secret.optional(),
  DB_DATABASE: Env.schema.string(),
  DB_SSL: Env.schema.boolean.optional(),

  REDIS_HOST: Env.schema.string({ format: 'host' }),
  REDIS_PORT: Env.schema.number(),
  REDIS_PASSWORD: Env.schema.secret.optional(),
  REDIS_DB: Env.schema.number.optional(),

  LIMITER_STORE: Env.schema.enum(['redis', 'memory'] as const),

  /** Directory of the default local storage backend. */
  STORAGE_LOCAL_DIR: Env.schema.string(),
  /** Allow provider endpoints on private networks (MinIO, Stalwart in the same Docker network...). */
  ALLOW_PRIVATE_NETWORK_TARGETS: Env.schema.boolean.optional(),
  /** Comma-separated hostnames always allowed as outbound targets (e.g. "minio,stalwart"). */
  SSRF_ALLOWED_HOSTS: Env.schema.string.optional(),

  /** Maximum accepted message size in bytes (inbound, SMTP gateway and API sending). */
  MAX_MESSAGE_BYTES: Env.schema.number.optional(),
  /** Public hostname/port clients use to reach the Relaynest SMTP gateway. */
  SMTP_GATEWAY_PUBLIC_HOST: Env.schema.string.optional(),
  SMTP_GATEWAY_PUBLIC_PORT: Env.schema.number.optional(),
  SMTP_GATEWAY_INTERNAL_URL: Env.schema.string.optional(),
  /** Public URL of the MCP Streamable HTTP endpoint, shown in connection instructions. */
  MCP_PUBLIC_URL: Env.schema.string.optional(),
  MCP_INTERNAL_URL: Env.schema.string.optional(),

  /** `open` lets anyone create an account (first user always allowed); `closed` requires an invitation. */
  SIGNUP_MODE: Env.schema.enum.optional(['open', 'closed'] as const),
  DNS_RESOLVERS: Env.schema.string.optional(),
  /** Documentation linked by the AI assistant. Defaults to the public documentation site. */
  DOCS_URL: Env.schema.string.optional(),
})
