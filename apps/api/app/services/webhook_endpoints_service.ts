import encryptor from '#services/crypto'
import { randomHex } from '@relaynest/core'
import WebhookEndpoint from '#models/webhook_endpoint'
import type ProviderConnection from '#models/provider_connection'
import { webhookUrl } from '#services/webhook_urls'

export function endpointSecretContext(id: string) {
  return `webhook_endpoint:${id}`
}

export function endpointSecret(endpoint: WebhookEndpoint): string {
  return encryptor.decryptString(endpoint.secret, endpointSecretContext(endpoint.id))
}

/** Returns (creating if needed) the webhook endpoint of a provider connection for a purpose. */
export async function ensureEndpoint(
  connection: ProviderConnection,
  purpose: 'inbound' | 'events',
  domainId: string | null = null
) {
  const existing = await WebhookEndpoint.query()
    .where({ providerConnectionId: connection.id, purpose })
    .first()
  if (existing) return existing
  const endpoint = new WebhookEndpoint()
  endpoint.merge({
    workspaceId: connection.workspaceId,
    providerConnectionId: connection.id,
    purpose,
    domainId,
    enabled: true,
    secretSource: 'relaynest',
    failureCount: 0,
  })
  endpoint.id = crypto.randomUUID()
  endpoint.secret = encryptor.encrypt(randomHex(32), endpointSecretContext(endpoint.id))
  await endpoint.save()
  return endpoint
}

/** Replaces the endpoint secret with one issued by the provider (e.g. Resend's whsec_). */
export async function setProviderSecret(endpoint: WebhookEndpoint, secret: string) {
  endpoint.secret = encryptor.encrypt(secret, endpointSecretContext(endpoint.id))
  endpoint.secretSource = 'provider'
  await endpoint.save()
}

export function presentEndpoint(endpoint: WebhookEndpoint, revealSecret = false) {
  return {
    id: endpoint.id,
    providerConnectionId: endpoint.providerConnectionId,
    purpose: endpoint.purpose,
    url: webhookUrl(endpoint),
    secretSource: endpoint.secretSource,
    secret:
      revealSecret && endpoint.secretSource === 'relaynest' ? endpointSecret(endpoint) : undefined,
    enabled: endpoint.enabled,
    lastReceivedAt: endpoint.lastReceivedAt?.toISO() ?? null,
    failureCount: endpoint.failureCount,
    externalRef: endpoint.externalRef,
  }
}
