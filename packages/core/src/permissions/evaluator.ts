import type { Scope } from '@relaynest/shared'
import { AuthorizationError, type Principal } from './principal.js'

export interface MessageAccessTarget {
  workspaceId: string
  mailboxId: string | null
  identityId: string | null
}

/** Central authorization rules shared by REST, MCP and the SMTP gateway. */
export class PermissionEvaluator {
  constructor(private readonly principal: Principal) {}

  has(scope: Scope): boolean {
    return this.principal.scopes.has(scope)
  }

  require(scope: Scope): void {
    if (!this.has(scope)) throw new AuthorizationError(`Missing required scope "${scope}"`, 'missing_scope')
  }

  requireWorkspace(workspaceId: string): void {
    if (workspaceId !== this.principal.workspaceId) {
      throw new AuthorizationError('Resource belongs to another workspace', 'workspace_mismatch')
    }
  }

  canAccessIdentity(identityId: string): boolean {
    return this.principal.identityIds === null || this.principal.identityIds.has(identityId)
  }

  canAccessMailbox(mailboxId: string): boolean {
    return this.principal.mailboxIds === null || this.principal.mailboxIds.has(mailboxId)
  }

  /** True when the principal is not restricted to specific identities or mailboxes. */
  get unrestricted(): boolean {
    return this.principal.identityIds === null && this.principal.mailboxIds === null
  }

  /**
   * A message is accessible when it belongs to the workspace and, for restricted
   * principals, either its mailbox or its identity is in the allow-list.
   */
  canReadMessage(target: MessageAccessTarget): boolean {
    if (target.workspaceId !== this.principal.workspaceId) return false
    if (!this.has('messages:read')) return false
    return this.#withinResourceScope(target)
  }

  canModifyMessage(target: MessageAccessTarget): boolean {
    if (target.workspaceId !== this.principal.workspaceId) return false
    if (!this.has('messages:write')) return false
    return this.#withinResourceScope(target)
  }

  requireMessageRead(target: MessageAccessTarget): void {
    if (!this.canReadMessage(target)) throw new AuthorizationError('Not allowed to read this message', 'message_forbidden')
  }

  requireMessageWrite(target: MessageAccessTarget): void {
    if (!this.canModifyMessage(target)) throw new AuthorizationError('Not allowed to modify this message', 'message_forbidden')
  }

  /** Sending requires `messages:send` and access to the sender identity. */
  requireSendAs(identityId: string): void {
    this.require('messages:send')
    if (!this.canAccessIdentity(identityId)) {
      throw new AuthorizationError('Not allowed to send from this identity', 'sender_forbidden')
    }
  }

  /** Infrastructure administration is never available to identity-restricted principals. */
  requireAdmin(scope: Scope): void {
    this.require(scope)
    if (!this.unrestricted) {
      throw new AuthorizationError('Identity- or mailbox-restricted principals cannot administer infrastructure', 'restricted_principal')
    }
  }

  #withinResourceScope(target: MessageAccessTarget): boolean {
    if (this.unrestricted) return true
    if (target.mailboxId && this.principal.mailboxIds?.has(target.mailboxId)) return true
    if (target.identityId && this.principal.identityIds?.has(target.identityId)) return true
    return false
  }
}
