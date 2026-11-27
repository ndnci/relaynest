import type { DeliveryEvent, DeliveryEventType, InboundEnvelope } from '@relaynest/provider-contracts'

interface SesMail {
  messageId: string
  timestamp?: string
  source?: string
  destination?: string[]
}

export interface ParsedSesNotification {
  envelope: InboundEnvelope | null
  deliveryEvents: DeliveryEvent[]
}

const EVENT_MAP: Record<string, DeliveryEventType> = {
  Send: 'sent',
  Delivery: 'delivered',
  DeliveryDelay: 'deferred',
  Bounce: 'bounced',
  Complaint: 'complained',
  Reject: 'rejected',
  'Rendering Failure': 'failed',
}

/**
 * Parses an SQS message body that carries an SNS envelope with an SES
 * notification: inbound `Received` notifications (S3 action) or delivery events
 * published by a configuration set / identity notifications.
 */
export function parseSesQueueMessage(body: string): ParsedSesNotification {
  let payload: Record<string, unknown> = JSON.parse(body)
  if (payload.Type === 'Notification' && typeof payload.Message === 'string') {
    payload = JSON.parse(payload.Message)
  }
  const type = (payload.notificationType ?? payload.eventType) as string | undefined
  const mail = payload.mail as SesMail | undefined
  if (!type || !mail) return { envelope: null, deliveryEvents: [] }

  if (type === 'Received') {
    const receipt = payload.receipt as {
      recipients: string[]
      timestamp: string
      action: { type: string; bucketName?: string; objectKey?: string }
      spamVerdict?: { status: string }
      virusVerdict?: { status: string }
      spfVerdict?: { status: string }
      dkimVerdict?: { status: string }
      dmarcVerdict?: { status: string }
    }
    if (receipt.action.type !== 'S3' || !receipt.action.bucketName || !receipt.action.objectKey) {
      return { envelope: null, deliveryEvents: [] }
    }
    return {
      envelope: {
        externalId: mail.messageId,
        recipients: receipt.recipients.map((r) => r.toLowerCase()),
        sender: mail.source,
        receivedAt: new Date(receipt.timestamp),
        fetchRef: { bucket: receipt.action.bucketName, key: receipt.action.objectKey },
        verdicts: {
          spam: receipt.spamVerdict?.status ?? 'UNKNOWN',
          virus: receipt.virusVerdict?.status ?? 'UNKNOWN',
          spf: receipt.spfVerdict?.status ?? 'UNKNOWN',
          dkim: receipt.dkimVerdict?.status ?? 'UNKNOWN',
          dmarc: receipt.dmarcVerdict?.status ?? 'UNKNOWN',
        },
      },
      deliveryEvents: [],
    }
  }

  const mapped = EVENT_MAP[type]
  if (!mapped) return { envelope: null, deliveryEvents: [] }
  const events: DeliveryEvent[] = []
  const base = { providerMessageId: mail.messageId, type: mapped, raw: payload }
  if (type === 'Bounce') {
    const bounce = payload.bounce as { bounceType: string; feedbackId: string; timestamp: string; bouncedRecipients: Array<{ emailAddress: string; diagnosticCode?: string }> }
    for (const r of bounce.bouncedRecipients) {
      events.push({
        ...base,
        externalEventId: `${bounce.feedbackId}:${r.emailAddress}`,
        recipient: r.emailAddress.toLowerCase(),
        occurredAt: new Date(bounce.timestamp),
        bounceType: bounce.bounceType === 'Permanent' ? 'permanent' : bounce.bounceType === 'Transient' ? 'transient' : 'undetermined',
        description: r.diagnosticCode,
      })
    }
  } else if (type === 'Complaint') {
    const complaint = payload.complaint as { feedbackId: string; timestamp: string; complainedRecipients: Array<{ emailAddress: string }>; complaintFeedbackType?: string }
    for (const r of complaint.complainedRecipients) {
      events.push({ ...base, externalEventId: `${complaint.feedbackId}:${r.emailAddress}`, recipient: r.emailAddress.toLowerCase(), occurredAt: new Date(complaint.timestamp), description: complaint.complaintFeedbackType })
    }
  } else if (type === 'Delivery') {
    const delivery = payload.delivery as { timestamp: string; recipients: string[]; smtpResponse?: string }
    for (const r of delivery.recipients) {
      events.push({ ...base, externalEventId: `${mail.messageId}:delivery:${r}`, recipient: r.toLowerCase(), occurredAt: new Date(delivery.timestamp), description: delivery.smtpResponse })
    }
  } else {
    const section = (payload[type.charAt(0).toLowerCase() + type.slice(1)] ?? {}) as { timestamp?: string; reason?: string }
    events.push({ ...base, externalEventId: `${mail.messageId}:${type}`, occurredAt: new Date(section.timestamp ?? mail.timestamp ?? Date.now()), description: section.reason })
  }
  return { envelope: null, deliveryEvents: events }
}
