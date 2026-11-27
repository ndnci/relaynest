import type { Scope } from '@relaynest/shared'

/**
 * The authenticated actor of a request, whatever the transport (REST session,
 * API/MCP token, SMTP credential). Every authorization decision goes through
 * `PermissionEvaluator` with a principal — never through UI state.
 */
export interface Principal {
  type: 'user' | 'token' | 'smtp_credential' | 'system'
  id: string
  workspaceId: string
  scopes: ReadonlySet<Scope>
  /** null = all identities in the workspace; otherwise an explicit allow-list. */
  identityIds: ReadonlySet<string> | null
  /** null = all mailboxes in the workspace; otherwise an explicit allow-list. */
  mailboxIds: ReadonlySet<string> | null
  userId?: string
}

export class AuthorizationError extends Error {
  readonly code: string
  constructor(message: string, code = 'forbidden') {
    super(message)
    this.name = 'AuthorizationError'
    this.code = code
  }
}
