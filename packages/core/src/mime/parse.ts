import { simpleParser, type AddressObject, type ParsedMail } from 'mailparser'
import { createHash } from 'node:crypto'

export interface ParsedAddress {
  address: string
  name: string
}

export interface ParsedAttachment {
  filename: string
  contentType: string
  size: number
  sha256: string
  contentId: string | null
  inline: boolean
  content: Buffer
}

export interface ParsedMessage {
  messageId: string | null
  inReplyTo: string | null
  references: string[]
  subject: string
  from: ParsedAddress | null
  sender: ParsedAddress | null
  replyTo: ParsedAddress[]
  to: ParsedAddress[]
  cc: ParsedAddress[]
  bcc: ParsedAddress[]
  date: Date | null
  text: string | null
  html: string | null
  headers: Array<{ name: string; value: string }>
  attachments: ParsedAttachment[]
  /** True when parsing hit a limit (size, attachment count) and content was truncated. */
  truncated: boolean
}

export interface ParseLimits {
  maxBytes: number
  maxAttachments: number
  maxHeaderCount: number
}

export const DEFAULT_PARSE_LIMITS: ParseLimits = {
  maxBytes: 50 * 1024 * 1024,
  maxAttachments: 100,
  maxHeaderCount: 500,
}

export class MimeTooLargeError extends Error {
  constructor(size: number, max: number) {
    super(`Message of ${size} bytes exceeds the ${max} bytes limit`)
    this.name = 'MimeTooLargeError'
  }
}

function addresses(value: AddressObject | AddressObject[] | undefined): ParsedAddress[] {
  if (!value) return []
  const list = Array.isArray(value) ? value : [value]
  const out: ParsedAddress[] = []
  const walk = (entries: AddressObject['value']) => {
    for (const entry of entries) {
      if (entry.group) walk(entry.group)
      else if (entry.address) out.push({ address: entry.address.toLowerCase(), name: entry.name ?? '' })
    }
  }
  for (const obj of list) walk(obj.value)
  return out
}

function headerToString(value: unknown): string {
  if (typeof value === 'string') return value
  if (value instanceof Date) return value.toISOString()
  if (Array.isArray(value)) return value.map(headerToString).join(', ')
  if (value && typeof value === 'object') {
    if ('text' in value && typeof (value as { text: unknown }).text === 'string') return (value as { text: string }).text
    if ('value' in value) return headerToString((value as { value: unknown }).value)
  }
  return String(value ?? '')
}

/**
 * Parses a raw RFC 5322 message with safeguards: size limit, attachment count
 * limit and header count limit. Malformed input never throws past this function
 * except for oversize messages; mailparser is tolerant of broken MIME.
 */
export async function parseMime(raw: Buffer, limits: ParseLimits = DEFAULT_PARSE_LIMITS): Promise<ParsedMessage> {
  if (raw.length > limits.maxBytes) throw new MimeTooLargeError(raw.length, limits.maxBytes)
  const parsed: ParsedMail = await simpleParser(raw, {
    skipImageLinks: true,
    skipTextToHtml: true,
    skipTextLinks: true,
    maxHtmlLengthToParse: 10 * 1024 * 1024,
  })
  let truncated = false
  const headers: Array<{ name: string; value: string }> = []
  for (const line of parsed.headerLines ?? []) {
    if (headers.length >= limits.maxHeaderCount) {
      truncated = true
      break
    }
    const idx = line.line.indexOf(':')
    headers.push({ name: line.key, value: idx >= 0 ? line.line.slice(idx + 1).trim() : headerToString(parsed.headers.get(line.key)) })
  }
  const attachments: ParsedAttachment[] = []
  for (const att of parsed.attachments ?? []) {
    if (attachments.length >= limits.maxAttachments) {
      truncated = true
      break
    }
    const content = att.content
    attachments.push({
      filename: sanitizeFilename(att.filename ?? `attachment-${attachments.length + 1}`),
      contentType: (att.contentType || 'application/octet-stream').toLowerCase(),
      size: content.length,
      sha256: createHash('sha256').update(content).digest('hex'),
      contentId: att.contentId ? att.contentId.replace(/^<|>$/g, '') : null,
      inline: att.contentDisposition === 'inline' || Boolean(att.related),
      content,
    })
  }
  const refs = parsed.references
  return {
    messageId: parsed.messageId ?? null,
    inReplyTo: parsed.inReplyTo ?? null,
    references: Array.isArray(refs) ? refs : refs ? refs.split(/\s+/).filter(Boolean) : [],
    subject: parsed.subject ?? '',
    from: addresses(parsed.from)[0] ?? null,
    sender: addresses(parsed.headers.get('sender') as AddressObject | undefined)[0] ?? null,
    replyTo: addresses(parsed.replyTo),
    to: addresses(parsed.to),
    cc: addresses(parsed.cc),
    bcc: addresses(parsed.bcc),
    date: parsed.date ?? null,
    text: parsed.text ?? null,
    html: typeof parsed.html === 'string' ? parsed.html : null,
    headers,
    attachments,
    truncated,
  }
}

/** Removes path separators, control characters and leading dots from a filename. */
export function sanitizeFilename(name: string): string {
  const cleaned = name
    // eslint-disable-next-line no-control-regex -- strip control characters from filenames
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[\\/]/g, '_')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 200)
  return cleaned || 'attachment'
}
