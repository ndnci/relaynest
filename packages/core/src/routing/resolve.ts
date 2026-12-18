import type { RoutingRuleMatchType } from '@relaynest/shared'

export interface RoutingIdentity {
  id: string
  address: string
  mailboxId: string | null
  canReceive: boolean
}

export interface RoutingAlias {
  id: string
  address: string
  identityId: string | null
  mailboxId: string | null
  forwardTo: string[]
  enabled: boolean
  /** A temporary address: from this instant on it receives nothing. */
  expiresAt?: Date | null
}

export interface RoutingRule {
  id: string
  domainId: string | null
  matchType: RoutingRuleMatchType
  pattern: string
  mailboxId: string
  priority: number
  enabled: boolean
}

export interface RoutingDomain {
  id: string
  name: string
  catchAllEnabled: boolean
  catchAllMailboxId: string | null
}

export interface RoutingContext {
  domains: RoutingDomain[]
  identities: RoutingIdentity[]
  aliases: RoutingAlias[]
  rules: RoutingRule[]
}

export type RouteDecision =
  | { recipient: string; accepted: true; mailboxId: string; identityId: string | null; aliasId: string | null; ruleId: string | null; via: 'identity' | 'alias' | 'rule' | 'catch_all'; forwardTo: string[] }
  | { recipient: string; accepted: false; reason: 'unknown_domain' | 'unknown_recipient' | 'identity_cannot_receive' | 'no_mailbox' | 'alias_expired' }

function matchesRule(rule: RoutingRule, local: string, address: string): boolean {
  switch (rule.matchType) {
    case 'exact':
      return address === rule.pattern.toLowerCase()
    case 'local_part_prefix':
      return local.startsWith(rule.pattern.toLowerCase())
    case 'regex':
      try {
        if (rule.pattern.length > 200) return false
        return new RegExp(rule.pattern, 'i').test(address)
      } catch {
        return false
      }
    case 'catch_all':
      return true
  }
}

/**
 * Resolves a recipient address to a mailbox. Order: explicit identity, alias,
 * routing rules by priority, then domain catch-all (disabled by default).
 * Unknown recipients are rejected unless catch-all is explicitly enabled.
 * Plus-addressing (`user+tag@`) falls back to the base address.
 * An expired temporary alias is rejected, even when a rule or the catch-all would match.
 */
export function resolveRecipient(recipient: string, ctx: RoutingContext, now: Date = new Date()): RouteDecision {
  const address = recipient.trim().toLowerCase()
  const at = address.lastIndexOf('@')
  const local = address.slice(0, at)
  const domainName = address.slice(at + 1)
  const domain = ctx.domains.find((d) => d.name === domainName)
  if (!domain) return { recipient: address, accepted: false, reason: 'unknown_domain' }
  const baseLocal = local.includes('+') ? local.slice(0, local.indexOf('+')) : local
  const candidates = baseLocal === local ? [address] : [address, `${baseLocal}@${domainName}`]

  for (const candidate of candidates) {
    const identity = ctx.identities.find((i) => i.address === candidate)
    if (identity) {
      if (!identity.canReceive) return { recipient: address, accepted: false, reason: 'identity_cannot_receive' }
      if (!identity.mailboxId) return { recipient: address, accepted: false, reason: 'no_mailbox' }
      return { recipient: address, accepted: true, mailboxId: identity.mailboxId, identityId: identity.id, aliasId: null, ruleId: null, via: 'identity', forwardTo: [] }
    }
    const expired = ctx.aliases.find((a) => a.address === candidate && a.expiresAt && a.expiresAt <= now)
    if (expired) return { recipient: address, accepted: false, reason: 'alias_expired' }
    const alias = ctx.aliases.find((a) => a.address === candidate && a.enabled)
    if (alias) {
      const target = alias.identityId ? ctx.identities.find((i) => i.id === alias.identityId) : undefined
      const mailboxId = alias.mailboxId ?? target?.mailboxId ?? null
      if (!mailboxId && alias.forwardTo.length === 0) return { recipient: address, accepted: false, reason: 'no_mailbox' }
      return { recipient: address, accepted: true, mailboxId: mailboxId ?? '', identityId: target?.id ?? null, aliasId: alias.id, ruleId: null, via: 'alias', forwardTo: alias.forwardTo }
    }
  }

  const rules = ctx.rules
    .filter((r) => r.enabled && (r.domainId === null || r.domainId === domain.id) && r.matchType !== 'catch_all')
    .sort((a, b) => a.priority - b.priority)
  for (const rule of rules) {
    if (matchesRule(rule, local, address)) {
      return { recipient: address, accepted: true, mailboxId: rule.mailboxId, identityId: null, aliasId: null, ruleId: rule.id, via: 'rule', forwardTo: [] }
    }
  }

  if (domain.catchAllEnabled && domain.catchAllMailboxId) {
    return { recipient: address, accepted: true, mailboxId: domain.catchAllMailboxId, identityId: null, aliasId: null, ruleId: null, via: 'catch_all', forwardTo: [] }
  }
  return { recipient: address, accepted: false, reason: 'unknown_recipient' }
}
