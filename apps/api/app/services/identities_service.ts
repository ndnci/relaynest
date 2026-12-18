import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import { splitEmail, type IdentityMode, type RoutingRuleMatchType } from '@relaynest/shared'
import Domain from '#models/domain'
import EmailIdentity from '#models/email_identity'
import EmailAlias from '#models/email_alias'
import Mailbox from '#models/mailbox'
import MailboxRoutingRule from '#models/mailbox_routing_rule'
import ProviderConnection from '#models/provider_connection'
import { ApiError } from '#services/api_error'
import { audit } from '#services/audit'

async function domainForAddress(workspaceId: string, address: string) {
  const parts = splitEmail(address)
  if (!parts) throw new ApiError('address_invalid', 422)
  const domain = await Domain.query().where({ workspaceId, name: parts.domain }).first()
  if (!domain) throw new ApiError('address_domain_unknown', 422, { domain: parts.domain })
  return { domain, address: `${parts.local}@${parts.domain}` }
}

/** The expiry of a temporary address: absent, null (none), or an ISO 8601 instant in the future. */
export function parseAliasExpiry(value: string | null | undefined) {
  if (value === undefined) return undefined
  if (value === null) return null
  const expiresAt = DateTime.fromISO(value, { setZone: true })
  if (!expiresAt.isValid || expiresAt <= DateTime.now())
    throw new ApiError('alias_expiry_invalid', 422)
  return expiresAt
}

async function assertMailbox(workspaceId: string, mailboxId: string | null | undefined) {
  if (!mailboxId) return
  const mailbox = await Mailbox.query().where({ id: mailboxId, workspaceId }).first()
  if (!mailbox) throw new ApiError('mailbox_not_found', 404)
}

async function assertAddressFree(
  workspaceId: string,
  address: string,
  except?: { identityId?: string; aliasId?: string }
) {
  const identity = await EmailIdentity.query()
    .where({ workspaceId, address })
    .if(except?.identityId, (q) => q.whereNot('id', except!.identityId!))
    .first()
  const alias = await EmailAlias.query()
    .where({ workspaceId, address })
    .if(except?.aliasId, (q) => q.whereNot('id', except!.aliasId!))
    .first()
  if (identity || alias) throw new ApiError('address_in_use', 409, { address })
}

export interface IdentityInput {
  address: string
  displayName?: string | null
  mode: IdentityMode
  mailboxId?: string | null
  sendingProviderId?: string | null
  createMailbox?: string | null
}

export class IdentitiesService {
  async create(workspaceId: string, input: IdentityInput) {
    const { domain, address } = await domainForAddress(workspaceId, input.address)
    await assertAddressFree(workspaceId, address)
    await assertMailbox(workspaceId, input.mailboxId)
    if (input.sendingProviderId) {
      const p = await ProviderConnection.query()
        .where({ id: input.sendingProviderId, workspaceId, kind: 'email' })
        .first()
      if (!p) throw new ApiError('provider_not_found', 404)
    }
    if (
      (input.mode === 'receive_only' || input.mode === 'send_receive') &&
      !domain.receivingEnabled
    ) {
      // Receiving identities are allowed but will not receive until the domain has a receiving provider.
    }
    return db.transaction(async (trx) => {
      let mailboxId = input.mailboxId ?? null
      if (!mailboxId && input.createMailbox) {
        const mailbox = await Mailbox.create(
          { workspaceId, name: input.createMailbox, backend: 'relaynest', syncState: {} },
          { client: trx }
        )
        mailboxId = mailbox.id
      }
      return EmailIdentity.create(
        {
          workspaceId,
          domainId: domain.id,
          address,
          displayName: input.displayName ?? null,
          mode: input.mode,
          mailboxId,
          sendingProviderId: input.sendingProviderId ?? null,
        },
        { client: trx }
      )
    })
  }

  async update(identity: EmailIdentity, input: Partial<Omit<IdentityInput, 'address'>>) {
    if (input.mailboxId !== undefined) await assertMailbox(identity.workspaceId, input.mailboxId)
    identity.merge({
      displayName: input.displayName !== undefined ? input.displayName : identity.displayName,
      mode: input.mode ?? identity.mode,
      mailboxId: input.mailboxId !== undefined ? input.mailboxId : identity.mailboxId,
      sendingProviderId:
        input.sendingProviderId !== undefined
          ? input.sendingProviderId
          : identity.sendingProviderId,
    })
    await identity.save()
    return identity
  }

  async createAlias(
    workspaceId: string,
    input: {
      address: string
      identityId?: string | null
      mailboxId?: string | null
      forwardTo?: string[]
      enabled?: boolean
      expiresAt?: string | null
    }
  ) {
    const expiresAt = parseAliasExpiry(input.expiresAt) ?? null
    const { domain, address } = await domainForAddress(workspaceId, input.address)
    await assertAddressFree(workspaceId, address)
    await assertMailbox(workspaceId, input.mailboxId)
    if (
      input.identityId &&
      !(await EmailIdentity.query().where({ id: input.identityId, workspaceId }).first())
    )
      throw new ApiError('identity_not_found', 404)
    if (!input.identityId && !input.mailboxId && !input.forwardTo?.length)
      throw new ApiError('alias_destination_required', 422)
    return EmailAlias.create({
      workspaceId,
      domainId: domain.id,
      address,
      identityId: input.identityId ?? null,
      mailboxId: input.mailboxId ?? null,
      forwardTo: input.forwardTo ?? [],
      enabled: input.enabled ?? true,
      expiresAt,
    })
  }

  /** Removes the temporary aliases whose expiry has passed (they already receive nothing). */
  async expireAliases(now = DateTime.now()) {
    const expired = await EmailAlias.query()
      .whereNotNull('expires_at')
      .where('expires_at', '<=', now.toSQL()!)
      .limit(1000)
    for (const alias of expired) {
      await alias.delete()
      await audit({
        workspaceId: alias.workspaceId,
        action: 'alias.expire',
        targetType: 'alias',
        targetId: alias.id,
        actorLabel: 'system',
        metadata: { address: alias.address, expiresAt: alias.expiresAt?.toUTC().toISO() ?? null },
      })
    }
    return expired.length
  }

  async createRule(
    workspaceId: string,
    input: {
      domainId?: string | null
      matchType: RoutingRuleMatchType
      pattern: string
      mailboxId: string
      priority?: number
      enabled?: boolean
    }
  ) {
    await assertMailbox(workspaceId, input.mailboxId)
    if (
      input.domainId &&
      !(await Domain.query().where({ id: input.domainId, workspaceId }).first())
    )
      throw new ApiError('domain_not_found', 404)
    if (input.matchType === 'regex') {
      try {
        new RegExp(input.pattern)
      } catch {
        throw new ApiError('routing_regex_invalid', 422)
      }
    }
    if (input.matchType === 'catch_all') throw new ApiError('routing_use_domain_catch_all', 422)
    return MailboxRoutingRule.create({
      workspaceId,
      domainId: input.domainId ?? null,
      matchType: input.matchType,
      pattern: input.pattern.toLowerCase(),
      mailboxId: input.mailboxId,
      priority: input.priority ?? 100,
      enabled: input.enabled ?? true,
    })
  }

  /** Catch-all is disabled by default and must be enabled explicitly with a destination mailbox. */
  async setCatchAll(domain: Domain, enabled: boolean, mailboxId: string | null) {
    if (enabled && !mailboxId) throw new ApiError('catch_all_mailbox_required', 422)
    await assertMailbox(domain.workspaceId, mailboxId)
    domain.catchAllEnabled = enabled
    domain.catchAllMailboxId = enabled ? mailboxId : null
    await domain.save()
    return domain
  }
}

export default new IdentitiesService()
