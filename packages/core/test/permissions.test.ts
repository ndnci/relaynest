import { describe, expect, it } from 'vitest'
import { PermissionEvaluator, AuthorizationError, type Principal } from '../src/index.js'
import type { Scope } from '@relaynest/shared'

const principal = (scopes: Scope[], identityIds: string[] | null = null, mailboxIds: string[] | null = null): Principal => ({
  type: 'token',
  id: 't1',
  workspaceId: 'w1',
  scopes: new Set(scopes),
  identityIds: identityIds ? new Set(identityIds) : null,
  mailboxIds: mailboxIds ? new Set(mailboxIds) : null,
})

describe('PermissionEvaluator', () => {
  const jobsAgent = new PermissionEvaluator(principal(['messages:read', 'messages:send', 'attachments:read'], ['id-jobs'], ['mb-recruitment']))

  it('allows reading the permitted identity/mailbox only', () => {
    expect(jobsAgent.canReadMessage({ workspaceId: 'w1', mailboxId: 'mb-recruitment', identityId: null })).toBe(true)
    expect(jobsAgent.canReadMessage({ workspaceId: 'w1', mailboxId: 'mb-support', identityId: 'id-support' })).toBe(false)
  })

  it('blocks cross-workspace access even for unrestricted principals', () => {
    const admin = new PermissionEvaluator(principal(['messages:read']))
    expect(admin.canReadMessage({ workspaceId: 'w2', mailboxId: 'x', identityId: null })).toBe(false)
  })

  it('enforces sender identity restrictions', () => {
    expect(() => jobsAgent.requireSendAs('id-jobs')).not.toThrow()
    expect(() => jobsAgent.requireSendAs('id-support')).toThrow(AuthorizationError)
  })

  it('denies infrastructure administration to restricted principals', () => {
    const restricted = new PermissionEvaluator(principal(['domains:write'], ['id-jobs']))
    expect(() => restricted.requireAdmin('domains:write')).toThrow(/restricted/)
    expect(() => jobsAgent.require('domains:write')).toThrow(/Missing required scope/)
  })

  it('requires messages:write to modify', () => {
    expect(jobsAgent.canModifyMessage({ workspaceId: 'w1', mailboxId: 'mb-recruitment', identityId: null })).toBe(false)
  })
})
