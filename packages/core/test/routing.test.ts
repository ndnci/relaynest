import { describe, expect, it } from 'vitest'
import { resolveRecipient, type RoutingContext } from '../src/index.js'

const ctx: RoutingContext = {
  domains: [
    { id: 'd1', name: 'example.com', catchAllEnabled: false, catchAllMailboxId: null },
    { id: 'd2', name: 'catch.example.com', catchAllEnabled: true, catchAllMailboxId: 'mb-catch' },
  ],
  identities: [
    { id: 'i-jobs', address: 'jobs@example.com', mailboxId: 'mb-rec', canReceive: true },
    { id: 'i-noreply', address: 'noreply@example.com', mailboxId: null, canReceive: false },
  ],
  aliases: [{ id: 'a1', address: 'careers@example.com', identityId: 'i-jobs', mailboxId: null, forwardTo: [], enabled: true }],
  rules: [{ id: 'r1', domainId: 'd1', matchType: 'local_part_prefix', pattern: 'cv-', mailboxId: 'mb-rec', priority: 1, enabled: true }],
}

describe('resolveRecipient', () => {
  it('routes identities, aliases and rules to mailboxes', () => {
    expect(resolveRecipient('Jobs@Example.com', ctx)).toMatchObject({ accepted: true, mailboxId: 'mb-rec', via: 'identity' })
    expect(resolveRecipient('careers@example.com', ctx)).toMatchObject({ accepted: true, mailboxId: 'mb-rec', via: 'alias' })
    expect(resolveRecipient('cv-123@example.com', ctx)).toMatchObject({ accepted: true, via: 'rule' })
  })
  it('supports plus addressing', () => {
    expect(resolveRecipient('jobs+linkedin@example.com', ctx)).toMatchObject({ accepted: true, identityId: 'i-jobs' })
  })
  it('rejects unknown recipients unless catch-all is enabled', () => {
    expect(resolveRecipient('random@example.com', ctx)).toMatchObject({ accepted: false, reason: 'unknown_recipient' })
    expect(resolveRecipient('random@catch.example.com', ctx)).toMatchObject({ accepted: true, via: 'catch_all', mailboxId: 'mb-catch' })
    expect(resolveRecipient('x@other.org', ctx)).toMatchObject({ accepted: false, reason: 'unknown_domain' })
  })
  it('rejects send-only identities', () => {
    expect(resolveRecipient('noreply@example.com', ctx)).toMatchObject({ accepted: false, reason: 'identity_cannot_receive' })
  })
  it('rejects an expired temporary alias from the instant it expires, catch-all included', () => {
    const now = new Date('2027-01-01T12:00:00Z')
    const temporary = (address: string, expiresAt: string) => ({ id: address, address, identityId: 'i-jobs', mailboxId: null, forwardTo: [], enabled: true, expiresAt: new Date(expiresAt) })
    const withTemporary: RoutingContext = {
      ...ctx,
      aliases: [...ctx.aliases, temporary('shop@example.com', '2027-01-01T12:00:01Z'), temporary('old@example.com', '2027-01-01T12:00:00Z'), temporary('gone@catch.example.com', '2026-12-31T00:00:00Z')],
    }
    expect(resolveRecipient('shop@example.com', withTemporary, now)).toMatchObject({ accepted: true, via: 'alias', mailboxId: 'mb-rec' })
    expect(resolveRecipient('old@example.com', withTemporary, now)).toMatchObject({ accepted: false, reason: 'alias_expired' })
    expect(resolveRecipient('old+tag@example.com', withTemporary, now)).toMatchObject({ accepted: false, reason: 'alias_expired' })
    expect(resolveRecipient('gone@catch.example.com', withTemporary, now)).toMatchObject({ accepted: false, reason: 'alias_expired' })
  })
})
