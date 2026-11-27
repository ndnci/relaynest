import type { HttpContext } from '@adonisjs/core/http'
import type { WebhookRequest } from '@relaynest/provider-contracts'
import WebhookEndpoint from '#models/webhook_endpoint'
import ProviderConnection from '#models/provider_connection'
import inbound from '#services/inbound_service'
import deliveryEvents from '#services/delivery_events_service'
import { endpointSecret } from '#services/webhook_endpoints_service'
import { instanceFor } from '#services/provider_factory'
import { ApiError } from '#services/api_error'

const MAX_RAW = 60 * 1024 * 1024

/** Reads the request body when the bodyparser did not (message/rfc822, octet-stream). */
async function readBody(ctx: HttpContext): Promise<Buffer> {
  const raw = ctx.request.raw()
  if (raw !== null && raw !== undefined) return Buffer.from(raw, 'utf8')
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of ctx.request.request) {
    size += (chunk as Buffer).length
    if (size > MAX_RAW) throw new ApiError('message_too_large', 413, { max: MAX_RAW })
    chunks.push(chunk as Buffer)
  }
  return Buffer.concat(chunks)
}

async function buildRequest(ctx: HttpContext): Promise<WebhookRequest> {
  const contentType = ctx.request.header('content-type') ?? ''
  const files: Record<string, Buffer> = {}
  let rawBody: Buffer
  let body: unknown
  if (contentType.startsWith('multipart/form-data')) {
    body = ctx.request.all()
    for (const [name, file] of Object.entries(ctx.request.allFiles())) {
      const f = Array.isArray(file) ? file[0] : file
      if (f?.tmpPath)
        files[name] = await import('node:fs/promises').then((fs) => fs.readFile(f.tmpPath!))
    }
    rawBody = Buffer.alloc(0)
  } else if (contentType.includes('json') || contentType.includes('x-www-form-urlencoded')) {
    rawBody = Buffer.from(ctx.request.raw() ?? '', 'utf8')
    body = ctx.request.body()
  } else {
    rawBody = await readBody(ctx)
    body = null
  }
  const headers: Record<string, string | undefined> = {}
  for (const [k, v] of Object.entries(ctx.request.headers()))
    headers[k.toLowerCase()] = Array.isArray(v) ? v.join(',') : v
  return { headers, rawBody, body, files, url: ctx.request.url(true) }
}

async function loadEndpoint(ctx: HttpContext, purpose: 'inbound' | 'events') {
  const id = ctx.params.endpointId
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw ApiError.notFound('webhook_endpoint')
  const endpoint = await WebhookEndpoint.query().where({ id, purpose, enabled: true }).first()
  if (!endpoint) throw ApiError.notFound('webhook_endpoint')
  return endpoint
}

export default class WebhooksController {
  /**
   * Inbound mail webhook. A 2xx is returned only after the message (or a
   * durable reference to it) is persisted; any failure returns non-2xx so the
   * provider retries.
   */
  async inbound(ctx: HttpContext) {
    const endpoint = await loadEndpoint(ctx, 'inbound')
    try {
      const results = await inbound.handleWebhook(endpoint, await buildRequest(ctx))
      return ctx.response.ok({ accepted: results.length, events: results })
    } catch (error) {
      endpoint.failureCount += 1
      await endpoint.save()
      throw error
    }
  }

  async events(ctx: HttpContext) {
    const endpoint = await loadEndpoint(ctx, 'events')
    const connection = await ProviderConnection.findOrFail(endpoint.providerConnectionId)
    const provider = await instanceFor(connection as ProviderConnection & { kind: 'email' })
    if (!provider.events)
      throw new ApiError('provider_no_events', 422, { provider: connection.name })
    const events = await provider.events.parseDeliveryWebhook(
      await buildRequest(ctx),
      endpointSecret(endpoint)
    )
    const applied = await deliveryEvents.record(connection, events)
    endpoint.lastReceivedAt = (await import('luxon')).DateTime.now()
    await endpoint.save()
    return ctx.response.ok({ received: events.length, applied })
  }
}
