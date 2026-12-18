import { SCOPES } from '@relaynest/shared'

type Op = [
  method: string,
  path: string,
  tag: string,
  summary: string,
  scope?: string,
  body?: string,
]

/** Route catalogue used to generate the OpenAPI 3.1 document. Keep in sync with start/routes.ts. */
const OPERATIONS: Op[] = [
  ['get', '/health/live', 'System', 'Liveness probe'],
  ['get', '/health/ready', 'System', 'Readiness probe (PostgreSQL + Redis)'],
  ['get', '/api/v1/auth/status', 'Auth', 'Whether the instance needs its first account'],
  ['post', '/api/v1/auth/signup', 'Auth', 'Create an account and workspace', undefined, 'Signup'],
  ['post', '/api/v1/auth/login', 'Auth', 'Start a session', undefined, 'Login'],
  ['post', '/api/v1/auth/logout', 'Auth', 'End the session'],
  ['get', '/api/v1/auth/me', 'Auth', 'Current user and workspaces'],
  ['get', '/api/v1/overview', 'Overview', 'Dashboard metrics', 'domains:read'],
  ['get', '/api/v1/token/self', 'Tokens', 'Introspect the calling token'],
  ['get', '/api/v1/workspace', 'Workspace', 'Current workspace'],
  ['patch', '/api/v1/workspace', 'Workspace', 'Update workspace settings', 'settings:manage'],
  ['get', '/api/v1/workspace/members', 'Workspace', 'List members', 'members:manage'],
  ['post', '/api/v1/workspace/members', 'Workspace', 'Add a member', 'members:manage'],
  [
    'get',
    '/api/v1/provider-definitions',
    'Providers',
    'Available provider adapters with capabilities and limitations',
    'providers:read',
  ],
  [
    'get',
    '/api/v1/providers',
    'Providers',
    'List provider connections (secrets are never returned)',
    'providers:read',
  ],
  [
    'post',
    '/api/v1/providers',
    'Providers',
    'Create a provider connection',
    'providers:manage',
    'ProviderConnectionInput',
  ],
  [
    'post',
    '/api/v1/providers/test',
    'Providers',
    'Test a configuration before saving',
    'providers:manage',
  ],
  ['get', '/api/v1/providers/{id}', 'Providers', 'Provider connection detail', 'providers:read'],
  [
    'patch',
    '/api/v1/providers/{id}',
    'Providers',
    'Update a provider connection',
    'providers:manage',
  ],
  [
    'delete',
    '/api/v1/providers/{id}',
    'Providers',
    'Delete a connection (remote resources are kept)',
    'providers:manage',
  ],
  ['post', '/api/v1/providers/{id}/test', 'Providers', 'Run a health check', 'providers:read'],
  [
    'get',
    '/api/v1/providers/{id}/statistics',
    'Providers',
    'Sending quota and statistics',
    'providers:read',
  ],
  [
    'post',
    '/api/v1/providers/{id}/infrastructure/plan',
    'Providers',
    'Dry-run of cloud resources to create',
    'providers:manage',
  ],
  [
    'post',
    '/api/v1/providers/{id}/infrastructure/apply',
    'Providers',
    'Create reviewed cloud resources (requires confirm)',
    'providers:manage',
  ],
  ['get', '/api/v1/providers/{id}/zones', 'Providers', 'List DNS zones', 'providers:read'],
  ['get', '/api/v1/domains', 'Domains', 'List domains', 'domains:read'],
  ['post', '/api/v1/domains', 'Domains', 'Add a domain', 'domains:write', 'DomainInput'],
  [
    'post',
    '/api/v1/domains/diagnose',
    'Domains',
    'Public DNS diagnostic and subdomain suggestions',
    'domains:read',
  ],
  [
    'post',
    '/api/v1/domains/suggest-subdomains',
    'Domains',
    'Random subdomain suggestions checked against DNS',
    'domains:read',
  ],
  ['get', '/api/v1/domains/{id}', 'Domains', 'Domain detail with DNS records', 'domains:read'],
  ['patch', '/api/v1/domains/{id}', 'Domains', 'Update DNS provider or catch-all', 'domains:write'],
  ['delete', '/api/v1/domains/{id}', 'Domains', 'Delete a domain', 'domains:write'],
  [
    'post',
    '/api/v1/domains/{id}/check',
    'Domains',
    'Verify DNS records and provider status',
    'domains:read',
  ],
  ['get', '/api/v1/domains/{id}/dns/plan', 'Domains', 'Dry-run of DNS changes', 'domains:read'],
  [
    'post',
    '/api/v1/domains/{id}/dns/apply',
    'Domains',
    'Apply confirmed DNS records',
    'domains:write',
  ],
  [
    'post',
    '/api/v1/domains/{id}/inbound',
    'Domains',
    'Configure inbound routing at the provider',
    'domains:write',
  ],
  ['get', '/api/v1/identities', 'Identities', 'List email identities', 'identities:read'],
  [
    'post',
    '/api/v1/identities',
    'Identities',
    'Create an identity',
    'identities:write',
    'IdentityInput',
  ],
  ['get', '/api/v1/identities/{id}', 'Identities', 'Identity detail', 'identities:read'],
  ['patch', '/api/v1/identities/{id}', 'Identities', 'Update an identity', 'identities:write'],
  ['delete', '/api/v1/identities/{id}', 'Identities', 'Delete an identity', 'identities:write'],
  ['get', '/api/v1/aliases', 'Identities', 'List aliases', 'identities:read'],
  [
    'post',
    '/api/v1/aliases',
    'Identities',
    'Create an alias, temporary when it has an expiry',
    'identities:write',
    'AliasInput',
  ],
  ['patch', '/api/v1/aliases/{id}', 'Identities', 'Update an alias', 'identities:write'],
  ['delete', '/api/v1/aliases/{id}', 'Identities', 'Delete an alias', 'identities:write'],
  ['get', '/api/v1/routing-rules', 'Mailboxes', 'List routing rules', 'mailboxes:read'],
  ['post', '/api/v1/routing-rules', 'Mailboxes', 'Create a routing rule', 'mailboxes:write'],
  ['get', '/api/v1/mailboxes', 'Mailboxes', 'List mailboxes', 'mailboxes:read'],
  ['post', '/api/v1/mailboxes', 'Mailboxes', 'Create a mailbox', 'mailboxes:write'],
  [
    'post',
    '/api/v1/mailboxes/{id}/provision',
    'Mailboxes',
    'Provision on the mailbox server (genuine IMAP)',
    'mailboxes:write',
  ],
  [
    'post',
    '/api/v1/mailboxes/{id}/imap-password',
    'Mailboxes',
    'Rotate the IMAP password',
    'mailboxes:write',
  ],
  [
    'post',
    '/api/v1/mailboxes/{id}/sync',
    'Mailboxes',
    'Import from an external IMAP mailbox',
    'mailboxes:write',
  ],
  ['get', '/api/v1/mailboxes/{id}/export', 'Mailboxes', 'Export as mbox', 'messages:read'],
  ['get', '/api/v1/smtp-credentials', 'SMTP', 'List SMTP credentials', 'smtp:read'],
  [
    'post',
    '/api/v1/smtp-credentials',
    'SMTP',
    'Create gateway or native credentials (password returned once)',
    'smtp:manage',
  ],
  [
    'post',
    '/api/v1/smtp-credentials/{id}/rotate',
    'SMTP',
    'Rotate (password returned once)',
    'smtp:manage',
  ],
  ['post', '/api/v1/smtp-credentials/{id}/revoke', 'SMTP', 'Revoke', 'smtp:manage'],
  ['post', '/api/v1/smtp-credentials/{id}/test', 'SMTP', 'Real SMTP AUTH test', 'smtp:read'],
  ['get', '/api/v1/messages', 'Messages', 'List and search messages', 'messages:read'],
  [
    'post',
    '/api/v1/messages/send',
    'Messages',
    'Send a message (supports Idempotency-Key)',
    'messages:send',
    'SendEmail',
  ],
  [
    'get',
    '/api/v1/messages/{id}',
    'Messages',
    'Message detail with sanitized HTML',
    'messages:read',
  ],
  ['get', '/api/v1/messages/{id}/raw', 'Messages', 'Original raw MIME', 'messages:read'],
  ['patch', '/api/v1/messages/{id}', 'Messages', 'Mark read / archive', 'messages:write'],
  ['delete', '/api/v1/messages/{id}', 'Messages', 'Delete', 'messages:write'],
  ['post', '/api/v1/messages/{id}/reply', 'Messages', 'Reply', 'messages:send'],
  ['post', '/api/v1/messages/{id}/forward', 'Messages', 'Forward', 'messages:send'],
  ['get', '/api/v1/threads/{id}', 'Messages', 'Thread', 'messages:read'],
  [
    'get',
    '/api/v1/attachments/{id}/download',
    'Messages',
    'Download an attachment',
    'attachments:read',
  ],
  ['get', '/api/v1/tokens', 'Tokens', 'List API/MCP tokens', 'tokens:manage'],
  [
    'post',
    '/api/v1/tokens',
    'Tokens',
    'Create a scoped token (value returned once)',
    'tokens:manage',
  ],
  ['post', '/api/v1/tokens/{id}/revoke', 'Tokens', 'Revoke a token', 'tokens:manage'],
  ['get', '/api/v1/audit-logs', 'Audit', 'Audit events', 'audit:read'],
  ['get', '/api/v1/storage', 'Storage', 'Storage backend, usage and retention', 'storage:read'],
  [
    'put',
    '/api/v1/storage/default',
    'Storage',
    'Select the default storage backend',
    'storage:manage',
  ],
  ['post', '/api/v1/retention-policies', 'Storage', 'Create a retention policy', 'storage:manage'],
  [
    'get',
    '/api/v1/system',
    'System',
    'Workers, queues, SMTP gateway and MCP status',
    'providers:read',
  ],
  [
    'get',
    '/api/v1/incoming-events',
    'System',
    'Incoming event log and dead letters',
    'messages:read',
  ],
  [
    'post',
    '/api/v1/incoming-events/{id}/retry',
    'System',
    'Retry a failed incoming event',
    'providers:manage',
  ],
  [
    'post',
    '/api/webhooks/inbound/{endpointId}',
    'Webhooks',
    'Inbound mail webhook (signature verified)',
  ],
  [
    'post',
    '/api/webhooks/events/{endpointId}',
    'Webhooks',
    'Delivery event webhook (signature verified)',
  ],
]

const SCHEMAS = {
  Error: {
    type: 'object',
    properties: {
      errors: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            code: { type: 'string' },
            message: { type: 'string' },
            field: { type: 'string' },
          },
          required: ['code', 'message'],
        },
      },
    },
  },
  Signup: {
    type: 'object',
    required: ['email', 'password'],
    properties: {
      email: { type: 'string', format: 'email' },
      password: { type: 'string', minLength: 12 },
      fullName: { type: 'string' },
      workspaceName: { type: 'string' },
    },
  },
  Login: {
    type: 'object',
    required: ['email', 'password'],
    properties: { email: { type: 'string', format: 'email' }, password: { type: 'string' } },
  },
  ProviderConnectionInput: {
    type: 'object',
    required: ['kind', 'providerKey', 'name', 'config'],
    properties: {
      kind: { enum: ['email', 'storage', 'dns', 'mailbox'] },
      providerKey: { type: 'string' },
      name: { type: 'string' },
      config: { type: 'object', additionalProperties: true },
      isDefault: { type: 'boolean' },
    },
  },
  DomainInput: {
    type: 'object',
    required: ['name', 'receivingEnabled'],
    properties: {
      name: { type: 'string' },
      emailProviderId: { type: 'string', format: 'uuid' },
      receivingProviderId: { type: 'string', format: 'uuid' },
      dnsProviderId: { type: 'string', format: 'uuid' },
      mailFromSubdomain: { type: 'string' },
      receivingEnabled: { type: 'boolean' },
      acknowledgeExistingMx: { type: 'boolean' },
    },
  },
  IdentityInput: {
    type: 'object',
    required: ['address', 'mode'],
    properties: {
      address: { type: 'string', format: 'email' },
      displayName: { type: 'string' },
      mode: { enum: ['send_receive', 'send_only', 'receive_only', 'disabled'] },
      mailboxId: { type: 'string', format: 'uuid' },
      createMailbox: { type: 'string' },
    },
  },
  AliasInput: {
    type: 'object',
    required: ['address'],
    properties: {
      address: { type: 'string', format: 'email' },
      identityId: { type: ['string', 'null'], format: 'uuid' },
      mailboxId: { type: ['string', 'null'], format: 'uuid' },
      forwardTo: { type: 'array', items: { type: 'string', format: 'email' }, maxItems: 10 },
      enabled: { type: 'boolean' },
      expiresAt: {
        type: ['string', 'null'],
        format: 'date-time',
        description:
          'A temporary address: it receives nothing from this instant on and is then removed. Must be in the future.',
      },
    },
  },
  SendEmail: {
    type: 'object',
    required: ['from', 'to', 'subject'],
    properties: {
      identityId: { type: 'string', format: 'uuid' },
      from: { type: 'string' },
      to: { type: 'array', items: { type: 'string' } },
      cc: { type: 'array', items: { type: 'string' } },
      bcc: { type: 'array', items: { type: 'string' } },
      replyTo: { type: 'array', items: { type: 'string' } },
      subject: { type: 'string' },
      text: { type: 'string' },
      html: { type: 'string' },
      headers: { type: 'object', additionalProperties: { type: 'string' } },
      scheduledAt: { type: 'string', format: 'date-time' },
      attachments: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            filename: { type: 'string' },
            contentType: { type: 'string' },
            contentBase64: { type: 'string' },
          },
        },
      },
    },
  },
}

export function buildOpenApiDocument() {
  const paths: Record<string, Record<string, unknown>> = {}
  for (const [method, path, tag, summary, scope, body] of OPERATIONS) {
    const params = [...path.matchAll(/\{(\w+)\}/g)].map((m) => ({
      name: m[1],
      in: 'path',
      required: true,
      schema: { type: 'string' },
    }))
    paths[path] ??= {}
    paths[path][method] = {
      tags: [tag],
      summary,
      description: scope ? `Required scope: \`${scope}\`` : undefined,
      parameters: params.length ? params : undefined,
      requestBody: body
        ? {
            required: true,
            content: { 'application/json': { schema: { $ref: `#/components/schemas/${body}` } } },
          }
        : undefined,
      security:
        path.startsWith('/api/v1/') && !path.startsWith('/api/v1/auth')
          ? [{ bearerToken: [] }, { session: [] }]
          : [],
      responses: {
        '200': { description: 'Success' },
        '4XX': {
          description: 'Error',
          content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
        },
      },
    }
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'Relaynest API',
      version: '1.2.0',
      description: `Provider-agnostic email infrastructure control plane. Scopes: ${SCOPES.join(', ')}.`,
    },
    servers: [{ url: '/' }],
    paths,
    components: {
      securitySchemes: {
        bearerToken: {
          type: 'http',
          scheme: 'bearer',
          description: 'Scoped API/MCP token (rn_...)',
        },
        session: { type: 'apiKey', in: 'cookie', name: 'relaynest_session' },
      },
      schemas: SCHEMAS,
    },
  }
}
