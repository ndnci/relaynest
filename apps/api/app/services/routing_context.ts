import type { RoutingContext } from '@relaynest/core'
import Domain from '#models/domain'
import EmailIdentity from '#models/email_identity'
import EmailAlias from '#models/email_alias'
import MailboxRoutingRule from '#models/mailbox_routing_rule'

/** Loads routing data for the domains of a set of recipients. */
export async function loadRoutingContext(
  workspaceId: string,
  recipients: string[]
): Promise<RoutingContext> {
  const domainNames = [
    ...new Set(recipients.map((r) => r.slice(r.lastIndexOf('@') + 1).toLowerCase())),
  ]
  const domains = await Domain.query()
    .where('workspaceId', workspaceId)
    .whereIn('name', domainNames.length ? domainNames : [''])
  const domainIds = domains.map((d) => d.id)
  const ids = domainIds.length ? domainIds : ['00000000-0000-0000-0000-000000000000']
  const [identities, aliases, rules] = await Promise.all([
    EmailIdentity.query().whereIn('domainId', ids),
    EmailAlias.query().whereIn('domainId', ids),
    MailboxRoutingRule.query()
      .where('workspaceId', workspaceId)
      .where((q) => q.whereIn('domainId', ids).orWhereNull('domainId')),
  ])
  return {
    domains: domains
      .filter((d) => d.receivingEnabled)
      .map((d) => ({
        id: d.id,
        name: d.name,
        catchAllEnabled: d.catchAllEnabled,
        catchAllMailboxId: d.catchAllMailboxId,
      })),
    identities: identities.map((i) => ({
      id: i.id,
      address: i.address,
      mailboxId: i.mailboxId,
      canReceive: i.canReceive,
    })),
    aliases: aliases.map((a) => ({
      id: a.id,
      address: a.address,
      identityId: a.identityId,
      mailboxId: a.mailboxId,
      forwardTo: a.forwardTo,
      enabled: a.enabled,
      expiresAt: a.expiresAt?.toJSDate() ?? null,
    })),
    rules: rules.map((r) => ({
      id: r.id,
      domainId: r.domainId,
      matchType: r.matchType,
      pattern: r.pattern,
      mailboxId: r.mailboxId,
      priority: r.priority,
      enabled: r.enabled,
    })),
  }
}
