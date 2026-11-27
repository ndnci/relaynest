import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { RelaynestApiError, type RelaynestApi } from './api-client.js'

type Shape = z.ZodRawShape
interface ToolDef<S extends Shape> {
  name: string
  title: string
  description: string
  scope: string
  readOnly?: boolean
  destructive?: boolean
  input: S
  run: (api: RelaynestApi, args: z.infer<z.ZodObject<S>>, tool: string) => Promise<unknown>
}

const id = (what: string) => z.string().uuid().describe(`${what} identifier (UUID)`)
const addresses = z.array(z.string().email()).max(100)
const page = { page: z.number().int().min(1).optional(), perPage: z.number().int().min(1).max(100).optional() }

function def<S extends Shape>(tool: ToolDef<S>) {
  return tool as unknown as ToolDef<Shape>
}

/** The catalogue of MCP tools with the scope each requires. */
export const TOOLS: ToolDef<Shape>[] = [
  def({ name: 'list_domains', title: 'List domains', description: 'List the email domains of the workspace with their verification status.', scope: 'domains:read', readOnly: true, input: {}, run: (api, _a, t) => api.request('GET', '/domains', { tool: t }) }),
  def({ name: 'get_domain', title: 'Get domain', description: 'Get a domain with its DNS records and provider assignment.', scope: 'domains:read', readOnly: true, input: { domainId: id('Domain') }, run: (api, a, t) => api.request('GET', `/domains/${a.domainId}`, { tool: t }) }),
  def({ name: 'check_domain_dns', title: 'Check domain DNS', description: 'Check the published DNS records of a domain against what its providers require and refresh its status.', scope: 'domains:read', readOnly: true, input: { domainId: id('Domain') }, run: (api, a, t) => api.request('POST', `/domains/${a.domainId}/check`, { tool: t }) }),
  def({ name: 'get_domain_dns_records', title: 'Get domain DNS records', description: 'List the DNS records required for a domain with their current status.', scope: 'domains:read', readOnly: true, input: { domainId: id('Domain') }, run: async (api, a, t) => ((await api.request<{ records: unknown[] }>('GET', `/domains/${a.domainId}`, { tool: t })).records) }),
  def({
    name: 'get_domain_status', title: 'Get domain status', description: 'Summarized verification status of a domain.', scope: 'domains:read', readOnly: true, input: { domainId: id('Domain') },
    run: async (api, a, t) => {
      const d = await api.request<{ name: string; status: string; verifiedAt: string | null; lastCheckedAt: string | null; receivingEnabled: boolean; records: Array<{ status: string; required: boolean }> }>('GET', `/domains/${a.domainId}`, { tool: t })
      return { name: d.name, status: d.status, verifiedAt: d.verifiedAt, lastCheckedAt: d.lastCheckedAt, receivingEnabled: d.receivingEnabled, requiredRecords: d.records.filter((r) => r.required).length, validRecords: d.records.filter((r) => r.required && r.status === 'valid').length }
    },
  }),
  def({ name: 'list_email_identities', title: 'List email identities', description: 'List the email identities (addresses) visible to this token.', scope: 'identities:read', readOnly: true, input: {}, run: (api, _a, t) => api.request('GET', '/identities', { tool: t }) }),
  def({ name: 'get_email_identity', title: 'Get email identity', description: 'Get an identity with its aliases.', scope: 'identities:read', readOnly: true, input: { identityId: id('Identity') }, run: (api, a, t) => api.request('GET', `/identities/${a.identityId}`, { tool: t }) }),
  def({ name: 'list_mailboxes', title: 'List mailboxes', description: 'List mailboxes (logical destinations of incoming mail) with message counts.', scope: 'mailboxes:read', readOnly: true, input: {}, run: (api, _a, t) => api.request('GET', '/mailboxes', { tool: t }) }),
  def({
    name: 'list_emails', title: 'List emails', description: 'List messages, newest first. Filter by mailbox, identity, direction, unread or archived.', scope: 'messages:read', readOnly: true,
    input: { mailboxId: id('Mailbox').optional(), identityId: id('Identity').optional(), direction: z.enum(['inbound', 'outbound']).optional(), unread: z.boolean().optional(), archived: z.boolean().optional(), ...page },
    run: (api, a, t) => api.request('GET', '/messages', { query: a, tool: t }),
  }),
  def({
    name: 'search_emails', title: 'Search emails', description: 'Full-text search over subject, sender and body. Supports quoted phrases and -exclusions.', scope: 'messages:read', readOnly: true,
    input: { query: z.string().min(1).max(200), mailboxId: id('Mailbox').optional(), identityId: id('Identity').optional(), from: z.string().optional(), dateFrom: z.string().optional().describe('ISO date'), dateTo: z.string().optional().describe('ISO date'), ...page },
    run: (api, a, t) => api.request('GET', '/messages', { query: { ...a, q: a.query, query: undefined }, tool: t }),
  }),
  def({
    name: 'read_email', title: 'Read email', description: 'Read a message: headers, recipients, plain-text body, attachments list. HTML is sanitized and only returned when includeHtml is true.', scope: 'messages:read', readOnly: true,
    input: { messageId: id('Message'), includeHtml: z.boolean().optional() },
    run: async (api, a, t) => {
      const m = await api.request<Record<string, unknown>>('GET', `/messages/${a.messageId}`, { tool: t })
      if (!a.includeHtml) delete m.html
      delete m.headers
      return m
    },
  }),
  def({ name: 'get_email_thread', title: 'Get email thread', description: 'List the messages of a conversation thread.', scope: 'messages:read', readOnly: true, input: { threadId: id('Thread') }, run: (api, a, t) => api.request('GET', `/threads/${a.threadId}`, { tool: t }) }),
  def({
    name: 'download_attachment', title: 'Download attachment', description: 'Download an attachment (max 10 MB) as base64.', scope: 'attachments:read', readOnly: true, input: { attachmentId: id('Attachment') },
    run: async (api, a, t) => {
      const body = await api.request<Buffer>('GET', `/attachments/${a.attachmentId}/download`, { tool: t })
      if (body.length > 10 * 1024 * 1024) throw new Error('Attachment larger than 10 MB; download it through the REST API instead')
      return { sizeBytes: body.length, contentBase64: body.toString('base64') }
    },
  }),
  def({ name: 'mark_email_as_read', title: 'Mark email as read', description: 'Mark a message as read (or unread with read=false).', scope: 'messages:write', input: { messageId: id('Message'), read: z.boolean().default(true) }, run: (api, a, t) => api.request('PATCH', `/messages/${a.messageId}`, { body: { isRead: a.read ?? true }, tool: t }) }),
  def({ name: 'archive_email', title: 'Archive email', description: 'Archive a message.', scope: 'messages:write', input: { messageId: id('Message') }, run: (api, a, t) => api.request('PATCH', `/messages/${a.messageId}`, { body: { isArchived: true }, tool: t }) }),
  def({ name: 'delete_email', title: 'Delete email', description: 'Delete a message (purged after the retention grace period).', scope: 'messages:write', destructive: true, input: { messageId: id('Message') }, run: async (api, a, t) => { await api.request('DELETE', `/messages/${a.messageId}`, { tool: t }); return { deleted: true } } }),
  def({
    name: 'send_email', title: 'Send email', description: 'Send an email from an identity this token may use. Delivery is asynchronous; the returned status is "queued".', scope: 'messages:send',
    input: { from: z.string().describe('Sender address (identity or alias)'), to: addresses.min(1), cc: addresses.optional(), bcc: addresses.optional(), replyTo: addresses.optional(), subject: z.string().max(998), text: z.string().optional(), html: z.string().optional(), scheduledAt: z.string().optional().describe('ISO date-time for scheduled delivery') },
    run: (api, a, t) => api.request('POST', '/messages/send', { body: a, tool: t }),
  }),
  def({ name: 'reply_email', title: 'Reply to email', description: 'Reply to a message (threading headers are set automatically).', scope: 'messages:send', input: { messageId: id('Message'), text: z.string().optional(), html: z.string().optional(), replyAll: z.boolean().optional(), from: z.string().optional() }, run: (api, a, t) => api.request('POST', `/messages/${a.messageId}/reply`, { body: { ...a, messageId: undefined }, tool: t }) }),
  def({ name: 'forward_email', title: 'Forward email', description: 'Forward a message with its attachments.', scope: 'messages:send', input: { messageId: id('Message'), to: addresses.min(1), text: z.string().optional(), from: z.string().optional() }, run: (api, a, t) => api.request('POST', `/messages/${a.messageId}/forward`, { body: { ...a, messageId: undefined }, tool: t }) }),
  def({ name: 'list_providers', title: 'List providers', description: 'List provider connections with health and capabilities (never secrets).', scope: 'providers:read', readOnly: true, input: { kind: z.enum(['email', 'storage', 'dns', 'mailbox']).optional() }, run: (api, a, t) => api.request('GET', '/providers', { query: a, tool: t }) }),
  def({ name: 'get_provider_status', title: 'Get provider status', description: 'Get the last known health of a provider connection.', scope: 'providers:read', readOnly: true, input: { providerId: id('Provider connection') }, run: async (api, a, t) => { const p = await api.request<Record<string, unknown>>('GET', `/providers/${a.providerId}`, { tool: t }); return { id: p.id, name: p.name, kind: p.kind, providerKey: p.providerKey, status: p.status, healthMessage: p.healthMessage, lastCheckedAt: p.lastCheckedAt, capabilities: p.capabilities } } }),
  def({ name: 'check_provider_connection', title: 'Check provider connection', description: 'Run a live health check of a provider connection.', scope: 'providers:read', readOnly: true, input: { providerId: id('Provider connection') }, run: (api, a, t) => api.request('POST', `/providers/${a.providerId}/test`, { tool: t }) }),
  def({
    name: 'create_email_identity', title: 'Create email identity', description: 'Create an email identity on a configured domain (administrative).', scope: 'identities:write',
    input: { address: z.string().email(), displayName: z.string().optional(), mode: z.enum(['send_receive', 'send_only', 'receive_only', 'disabled']).default('send_receive'), mailboxId: id('Mailbox').optional(), createMailbox: z.string().optional().describe('Create a new mailbox with this name') },
    run: (api, a, t) => api.request('POST', '/identities', { body: a, tool: t }),
  }),
  def({ name: 'create_alias', title: 'Create alias', description: 'Create an alias routed to an identity or mailbox (administrative).', scope: 'identities:write', input: { address: z.string().email(), identityId: id('Identity').optional(), mailboxId: id('Mailbox').optional(), forwardTo: addresses.max(10).optional() }, run: (api, a, t) => api.request('POST', '/aliases', { body: a, tool: t }) }),
  def({ name: 'create_mailbox', title: 'Create mailbox', description: 'Create a Relaynest mailbox (administrative).', scope: 'mailboxes:write', input: { name: z.string().min(1).max(120), description: z.string().optional() }, run: (api, a, t) => api.request('POST', '/mailboxes', { body: a, tool: t }) }),
  def({ name: 'get_smtp_credentials', title: 'Get SMTP credentials', description: 'List SMTP credentials (host, port, username, status). Passwords are never retrievable after creation.', scope: 'smtp:read', readOnly: true, input: { identityId: id('Identity').optional() }, run: (api, a, t) => api.request('GET', '/smtp-credentials', { query: a, tool: t }) }),
  def({ name: 'rotate_smtp_credentials', title: 'Rotate SMTP credentials', description: 'Rotate an SMTP credential; the new password is returned once.', scope: 'smtp:manage', destructive: true, input: { credentialId: id('SMTP credential') }, run: (api, a, t) => api.request('POST', `/smtp-credentials/${a.credentialId}/rotate`, { tool: t }) }),
  def({ name: 'revoke_smtp_credentials', title: 'Revoke SMTP credentials', description: 'Permanently revoke an SMTP credential.', scope: 'smtp:manage', destructive: true, input: { credentialId: id('SMTP credential') }, run: (api, a, t) => api.request('POST', `/smtp-credentials/${a.credentialId}/revoke`, { tool: t }) }),
]

function toResult(value: unknown): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(value ?? { ok: true }, null, 2) }] }
}

/** Registers only the tools allowed by the token's scopes. */
export function registerTools(server: McpServer, api: RelaynestApi, scopes: string[]): string[] {
  const granted = new Set(scopes)
  const registered: string[] = []
  for (const tool of TOOLS) {
    if (!granted.has(tool.scope)) continue
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: `${tool.description} Requires scope ${tool.scope}.`,
        inputSchema: tool.input,
        annotations: { readOnlyHint: Boolean(tool.readOnly), destructiveHint: Boolean(tool.destructive), openWorldHint: false },
      },
      async (args: Record<string, unknown>) => {
        try {
          return toResult(await tool.run(api, args as never, tool.name))
        } catch (error) {
          const message = error instanceof RelaynestApiError ? `${error.message} (${error.code ?? error.status})` : (error as Error).message
          return { isError: true, content: [{ type: 'text', text: message }] }
        }
      }
    )
    registered.push(tool.name)
  }
  return registered
}
