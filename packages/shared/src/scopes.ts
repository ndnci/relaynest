import type { WorkspaceRole } from './enums.js'

/**
 * Permission scopes shared by the REST API, MCP server and SMTP gateway.
 * A principal (user session or API/MCP token) holds a set of scopes, optionally
 * restricted to specific identities and mailboxes.
 */
export const SCOPES = [
  'domains:read',
  'domains:write',
  'identities:read',
  'identities:write',
  'mailboxes:read',
  'mailboxes:write',
  'messages:read',
  'messages:write',
  'messages:send',
  'attachments:read',
  'smtp:read',
  'smtp:manage',
  'providers:read',
  'providers:manage',
  'storage:read',
  'storage:manage',
  'tokens:manage',
  'members:manage',
  'audit:read',
  'settings:manage',
] as const
export type Scope = (typeof SCOPES)[number]

/** Scopes that grant infrastructure administration. Never granted by presets other than admin. */
export const ADMIN_SCOPES: readonly Scope[] = [
  'domains:write',
  'identities:write',
  'mailboxes:write',
  'smtp:manage',
  'providers:manage',
  'storage:manage',
  'tokens:manage',
  'members:manage',
  'settings:manage',
]

export const READ_SCOPES: readonly Scope[] = [
  'domains:read',
  'identities:read',
  'mailboxes:read',
  'messages:read',
  'attachments:read',
  'smtp:read',
  'providers:read',
  'storage:read',
]

/** Scope presets offered when creating API/MCP tokens. */
export const SCOPE_PRESETS = {
  read_only: ['identities:read', 'mailboxes:read', 'messages:read', 'attachments:read', 'domains:read'],
  send_only: ['identities:read', 'messages:send'],
  agent: [
    'identities:read',
    'mailboxes:read',
    'messages:read',
    'messages:write',
    'messages:send',
    'attachments:read',
  ],
  monitoring: ['domains:read', 'providers:read', 'storage:read', 'identities:read', 'mailboxes:read'],
  admin: [...SCOPES],
} as const satisfies Record<string, readonly Scope[]>
export type ScopePreset = keyof typeof SCOPE_PRESETS

/** RBAC: scopes granted to workspace members by role. */
export const ROLE_SCOPES: Record<WorkspaceRole, readonly Scope[]> = {
  owner: SCOPES,
  admin: SCOPES,
  operator: [
    ...READ_SCOPES,
    'messages:write',
    'messages:send',
    'identities:write',
    'mailboxes:write',
    'smtp:manage',
    'audit:read',
  ],
  viewer: READ_SCOPES,
}

export function isScope(value: string): value is Scope {
  return (SCOPES as readonly string[]).includes(value)
}
