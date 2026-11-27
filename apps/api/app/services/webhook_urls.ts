import env from '#start/env'
import type WebhookEndpoint from '#models/webhook_endpoint'

/** Public URL of a webhook endpoint, served through the web app's /api proxy. */
export function webhookUrl(endpoint: Pick<WebhookEndpoint, 'id' | 'purpose'>): string {
  const base = env.get('PUBLIC_URL').replace(/\/$/, '')
  return `${base}/api/webhooks/${endpoint.purpose}/${endpoint.id}`
}
