import db from '@adonisjs/lucid/services/db'
import { generateApiToken } from '@relaynest/core'
import { SCOPES, type Scope } from '@relaynest/shared'
import User from '#models/user'
import Workspace from '#models/workspace'
import WorkspaceMember from '#models/workspace_member'
import ApiToken from '#models/api_token'
import Domain from '#models/domain'
import Mailbox from '#models/mailbox'
import EmailIdentity from '#models/email_identity'
import ProviderConnection from '#models/provider_connection'

const TABLES = [
  'ai_messages',
  'ai_conversations',
  'ai_provider_connections',
  'audit_logs',
  'provider_events',
  'incoming_events',
  'webhook_endpoints',
  'delivery_attempts',
  'message_attachments',
  'message_recipients',
  'messages',
  'message_threads',
  'storage_objects',
  'smtp_credentials',
  'api_tokens',
  'retention_policies',
  'mailbox_routing_rules',
  'email_aliases',
  'email_identities',
  'domain_dns_records',
  'domains',
  'mailboxes',
  'provider_connections',
  'workspace_members',
  'workspaces',
  'users',
]

export async function resetDatabase() {
  await db.rawQuery(`TRUNCATE ${TABLES.join(', ')} CASCADE`)
}

export async function createWorkspace(name = 'Test') {
  const user = await User.create({
    email: `${crypto.randomUUID().slice(0, 8)}@example.com`,
    password: 'a-very-long-password',
    fullName: null,
    isActive: true,
    locale: 'en',
  })
  const workspace = await Workspace.create({
    name,
    slug: `ws-${crypto.randomUUID().slice(0, 8)}`,
    settings: {},
  })
  await WorkspaceMember.create({ workspaceId: workspace.id, userId: user.id, role: 'owner' })
  return { user, workspace }
}

export async function createToken(
  workspaceId: string,
  opts: {
    scopes?: Scope[]
    identityIds?: string[] | null
    mailboxIds?: string[] | null
    expired?: boolean
    revoked?: boolean
  } = {}
) {
  const generated = generateApiToken('rn')
  const { DateTime } = await import('luxon')
  await ApiToken.create({
    workspaceId,
    createdByUserId: null,
    name: 'test',
    kind: 'api',
    publicId: generated.publicId,
    tokenHash: generated.hash,
    scopes: opts.scopes ?? [...SCOPES],
    identityIds: opts.identityIds ?? null,
    mailboxIds: opts.mailboxIds ?? null,
    expiresAt: opts.expired ? DateTime.now().minus({ days: 1 }) : null,
    revokedAt: opts.revoked ? DateTime.now() : null,
  })
  return generated.token
}

/** Workspace with a webhook receiving provider, a domain and two identities/mailboxes. */
export async function createMailSetup() {
  const { workspace, user } = await createWorkspace()
  const receiver = await ProviderConnection.create({
    workspaceId: workspace.id,
    kind: 'email',
    providerKey: 'generic-webhook',
    name: 'Inbound',
    config: {},
    secrets: null,
    status: 'unknown',
    capabilities: {},
    resources: {},
    isDefault: false,
  })
  const domain = await Domain.create({
    workspaceId: workspace.id,
    name: 'example.test',
    isSubdomain: false,
    status: 'verified',
    receivingEnabled: true,
    receivingProviderId: receiver.id,
    catchAllEnabled: false,
    providerDetails: {},
  })
  const jobsBox = await Mailbox.create({
    workspaceId: workspace.id,
    name: 'recruitment',
    backend: 'relaynest',
    syncState: {},
  })
  const supportBox = await Mailbox.create({
    workspaceId: workspace.id,
    name: 'support',
    backend: 'relaynest',
    syncState: {},
  })
  const jobs = await EmailIdentity.create({
    workspaceId: workspace.id,
    domainId: domain.id,
    address: 'jobs@example.test',
    mode: 'send_receive',
    mailboxId: jobsBox.id,
  })
  const support = await EmailIdentity.create({
    workspaceId: workspace.id,
    domainId: domain.id,
    address: 'support@example.test',
    mode: 'send_receive',
    mailboxId: supportBox.id,
  })
  return { workspace, user, receiver, domain, jobsBox, supportBox, jobs, support }
}

export function rawMessage(opts: {
  to: string
  subject: string
  html?: string
  attachment?: boolean
}) {
  const lines = [
    `From: Alice <alice@example.org>`,
    `To: ${opts.to}`,
    `Subject: ${opts.subject}`,
    `Message-ID: <${crypto.randomUUID()}@example.org>`,
    'MIME-Version: 1.0',
  ]
  if (opts.attachment) {
    lines.push(
      'Content-Type: multipart/mixed; boundary="b"',
      '',
      '--b',
      'Content-Type: text/html; charset=utf-8',
      '',
      opts.html ?? '<p>Hello</p>',
      '--b',
      'Content-Type: application/pdf; name="cv.pdf"',
      'Content-Disposition: attachment; filename="cv.pdf"',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from('%PDF-1.4').toString('base64'),
      '--b--',
      ''
    )
  } else {
    lines.push('Content-Type: text/html; charset=utf-8', '', opts.html ?? '<p>Hello</p>', '')
  }
  return Buffer.from(lines.join('\r\n'))
}
