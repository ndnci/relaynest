import MailComposer from 'nodemailer/lib/mail-composer/index.js'
import { randomBytes } from 'node:crypto'

export interface BuildMessageInput {
  from: string
  to: string[]
  cc?: string[]
  bcc?: string[]
  replyTo?: string[]
  subject: string
  text?: string
  html?: string
  headers?: Record<string, string>
  messageId?: string
  inReplyTo?: string
  references?: string[]
  date?: Date
  attachments?: Array<{ filename: string; contentType: string; content: Buffer; contentId?: string; inline?: boolean }>
}

/** Headers that callers must not override through `custom headers`. */
const PROTECTED_HEADERS = new Set([
  'from',
  'to',
  'cc',
  'bcc',
  'sender',
  'return-path',
  'message-id',
  'date',
  'content-type',
  'content-transfer-encoding',
  'mime-version',
  'dkim-signature',
  'received',
])

export function filterCustomHeaders(headers: Record<string, string> = {}): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [name, value] of Object.entries(headers)) {
    if (!/^[A-Za-z0-9-]{1,76}$/.test(name)) continue
    if (PROTECTED_HEADERS.has(name.toLowerCase())) continue
    out[name] = String(value).replace(/[\r\n]+/g, ' ').slice(0, 998)
  }
  return out
}

export function generateMessageId(domain: string): string {
  return `<${Date.now().toString(36)}.${randomBytes(12).toString('hex')}@${domain}>`
}

/** Builds a complete RFC 5322 message. BCC is excluded from headers but kept in the envelope. */
export async function buildMime(input: BuildMessageInput): Promise<Buffer> {
  const composer = new MailComposer({
    from: input.from,
    to: input.to,
    cc: input.cc,
    bcc: input.bcc,
    replyTo: input.replyTo,
    subject: input.subject,
    text: input.text,
    html: input.html,
    headers: filterCustomHeaders(input.headers),
    messageId: input.messageId,
    inReplyTo: input.inReplyTo,
    references: input.references,
    date: input.date ?? new Date(),
    attachments: input.attachments?.map((a) => ({
      filename: a.filename,
      contentType: a.contentType,
      content: a.content,
      cid: a.contentId,
      contentDisposition: a.inline ? ('inline' as const) : ('attachment' as const),
    })),
  })
  const node = composer.compile()
  node.keepBcc = false
  return new Promise((resolve, reject) => {
    node.build((error: Error | null, message: Buffer) => (error ? reject(error) : resolve(message)))
  })
}
