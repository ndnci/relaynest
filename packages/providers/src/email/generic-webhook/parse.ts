import { createHash } from 'node:crypto'
import { verifyRelaynestSignature } from '@relaynest/core'
import { WebhookVerificationError, type InboundEnvelope, type WebhookRequest } from '@relaynest/provider-contracts'
import { header } from '../../util.js'

/**
 * Relaynest raw-MIME webhook protocol, shared by the Cloudflare Email Worker and
 * the generic webhook receiver: body = raw RFC 5322 message, headers carry the
 * envelope and an HMAC signature.
 */
export function verifyRawMimeWebhook(request: WebhookRequest, secret: string): void {
  try {
    verifyRelaynestSignature({ secret, header: header(request, 'x-relaynest-signature'), rawBody: request.rawBody })
  } catch (error) {
    throw new WebhookVerificationError((error as Error).message)
  }
}

export function parseRawMimeWebhook(request: WebhookRequest): InboundEnvelope[] {
  const recipients = (header(request, 'x-relaynest-recipients') ?? '')
    .split(',')
    .map((r) => r.trim().toLowerCase())
    .filter(Boolean)
  if (recipients.length === 0) throw new WebhookVerificationError('Missing x-relaynest-recipients header')
  if (request.rawBody.length === 0) throw new WebhookVerificationError('Empty message body')
  const digest = createHash('sha256').update(request.rawBody).update(recipients.join(',')).digest('hex')
  return [{
    externalId: header(request, 'x-relaynest-event-id') ?? digest,
    recipients,
    sender: header(request, 'x-relaynest-sender'),
    rawMime: request.rawBody,
    receivedAt: new Date(),
  }]
}
