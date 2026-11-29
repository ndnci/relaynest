import { describe, expect, it } from 'vitest'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { TOOLS, registerTools } from '../src/tools.js'
import type { RelaynestApi } from '@relaynest/agent-tools'

const REQUIRED = [
  'list_domains', 'get_domain', 'check_domain_dns', 'get_domain_dns_records', 'get_domain_status',
  'list_email_identities', 'get_email_identity', 'list_mailboxes',
  'list_emails', 'search_emails', 'read_email', 'get_email_thread', 'download_attachment', 'mark_email_as_read', 'archive_email', 'delete_email',
  'send_email', 'reply_email', 'forward_email',
  'list_providers', 'get_provider_status', 'check_provider_connection',
  'create_email_identity', 'create_alias', 'create_mailbox', 'get_smtp_credentials', 'rotate_smtp_credentials', 'revoke_smtp_credentials',
]

describe('MCP tool catalogue', () => {
  it('implements every required tool', () => {
    expect(TOOLS.map((t) => t.name).sort()).toEqual([...REQUIRED].sort())
  })

  it('only registers tools allowed by the token scopes', () => {
    const server = new McpServer({ name: 't', version: '1' })
    const registered = registerTools(server, {} as RelaynestApi, ['messages:read', 'attachments:read'])
    expect(registered).toContain('read_email')
    expect(registered).toContain('download_attachment')
    expect(registered).not.toContain('send_email')
    expect(registered).not.toContain('create_email_identity')
    expect(registered).not.toContain('list_domains')
  })

  it('requires administrative scopes for administration tools', () => {
    const admin = TOOLS.filter((t) => t.name.startsWith('create_') || t.name.includes('smtp_credentials') && t.name !== 'get_smtp_credentials')
    for (const t of admin) expect(['identities:write', 'mailboxes:write', 'smtp:manage']).toContain(t.scope)
  })
})

import { MCP_TOOLS } from '@relaynest/shared'

describe('shared MCP catalogue', () => {
  it('matches the server implementation (names and scopes)', () => {
    expect(TOOLS.map((t) => [t.name, t.scope]).sort()).toEqual(MCP_TOOLS.map((t) => [t.name, t.scope]).sort())
  })
})
