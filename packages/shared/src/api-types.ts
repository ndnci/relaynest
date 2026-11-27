/** Shared REST payload shapes used by the web app, MCP server and SMTP gateway. */

export interface PaginationMeta {
  total: number
  perPage: number
  currentPage: number
  lastPage: number
}

export interface Paginated<T> {
  data: T[]
  meta: PaginationMeta
}

export interface ApiErrorBody {
  errors: Array<{ message: string; code?: string; field?: string; rule?: string }>
}

export interface SendEmailInput {
  identityId?: string
  from: string
  to: string[]
  cc?: string[]
  bcc?: string[]
  replyTo?: string[]
  subject: string
  text?: string
  html?: string
  headers?: Record<string, string>
  inReplyToMessageId?: string
  scheduledAt?: string
  attachments?: Array<{ filename: string; contentType?: string; contentBase64: string }>
}

/** Response of the internal SMTP authentication endpoint used by the gateway. */
export interface SmtpAuthResult {
  credentialId: string
  workspaceId: string
  allowedSenders: string[]
  rateLimitPerHour: number
  maxMessageBytes: number
}
