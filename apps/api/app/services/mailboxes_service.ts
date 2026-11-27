import { DateTime } from 'luxon'
import { generatePassword } from '@relaynest/core'
import Mailbox from '#models/mailbox'
import EmailIdentity from '#models/email_identity'
import EmailAlias from '#models/email_alias'
import ProviderConnection from '#models/provider_connection'
import Message from '#models/message'
import { instanceFor } from '#services/provider_factory'
import inbound from '#services/inbound_service'
import { ApiError } from '#services/api_error'

export interface MailboxInput {
  name: string
  description?: string | null
  backend?: 'relaynest' | 'external'
  mailboxProviderId?: string | null
  externalAddress?: string | null
  syncFolder?: string | null
}

async function mailboxProvider(mailbox: Mailbox) {
  if (!mailbox.mailboxProviderId) throw new ApiError('mailbox_no_provider', 422)
  const connection = await ProviderConnection.query()
    .where({ id: mailbox.mailboxProviderId, workspaceId: mailbox.workspaceId, kind: 'mailbox' })
    .firstOrFail()
  return {
    connection,
    provider: await instanceFor(connection as ProviderConnection & { kind: 'mailbox' }),
  }
}

export async function presentMailbox(m: Mailbox) {
  const [identities, counts] = await Promise.all([
    EmailIdentity.query().where('mailboxId', m.id).select('id', 'address', 'mode'),
    Message.query()
      .where('mailboxId', m.id)
      .whereNull('deletedAt')
      .select(
        Message.query().client.raw('count(*) as total'),
        Message.query().client.raw(
          "count(*) filter (where is_read = false and direction = 'inbound') as unread"
        )
      )
      .first(),
  ])
  let provider: { key: string; name: string; capabilities: unknown; endpoints: unknown } | null =
    null
  if (m.mailboxProviderId) {
    const connection = await ProviderConnection.find(m.mailboxProviderId)
    if (connection) {
      try {
        const instance = await instanceFor(connection as ProviderConnection & { kind: 'mailbox' })
        provider = {
          key: connection.providerKey,
          name: connection.name,
          capabilities: instance.capabilities,
          endpoints: instance.getEndpoints(),
        }
      } catch {
        provider = {
          key: connection.providerKey,
          name: connection.name,
          capabilities: null,
          endpoints: null,
        }
      }
    }
  }
  return {
    id: m.id,
    name: m.name,
    description: m.description,
    backend: m.backend,
    mailboxProviderId: m.mailboxProviderId,
    externalId: m.externalId,
    externalAddress: m.externalAddress,
    syncState: m.syncState,
    identities: identities.map((i) => ({ id: i.id, address: i.address, mode: i.mode })),
    messageCount: Number(counts?.$extras.total ?? 0),
    unreadCount: Number(counts?.$extras.unread ?? 0),
    provider,
    createdAt: m.createdAt.toISO(),
  }
}

export class MailboxesService {
  async create(workspaceId: string, input: MailboxInput) {
    if (await Mailbox.query().where({ workspaceId, name: input.name }).first())
      throw new ApiError('mailbox_exists', 409)
    if (input.backend === 'external') {
      if (!input.mailboxProviderId) throw new ApiError('mailbox_no_provider', 422)
      const connection = await ProviderConnection.query()
        .where({ id: input.mailboxProviderId, workspaceId, kind: 'mailbox' })
        .first()
      if (!connection) throw new ApiError('provider_not_found', 404)
    }
    return Mailbox.create({
      workspaceId,
      name: input.name,
      description: input.description ?? null,
      backend: input.backend ?? 'relaynest',
      mailboxProviderId: input.backend === 'external' ? input.mailboxProviderId! : null,
      externalAddress: input.externalAddress?.toLowerCase() ?? null,
      syncState: input.syncFolder ? { folder: input.syncFolder } : {},
    })
  }

  /**
   * Provisions a genuine mailbox on a mailbox server (Stalwart). Returns IMAP
   * credentials once. Never called for SES-only setups: they have no IMAP.
   */
  async provision(mailbox: Mailbox) {
    const { provider } = await mailboxProvider(mailbox)
    if (!provider.capabilities.provisionMailboxes || !provider.createMailbox)
      throw new ApiError('mailbox_provider_cannot_provision', 422)
    if (mailbox.externalId) throw new ApiError('mailbox_already_provisioned', 409)
    const address = mailbox.externalAddress
    if (!address) throw new ApiError('mailbox_address_required', 422)
    const domain = address.slice(address.indexOf('@') + 1)
    await provider.ensureDomain?.(domain)
    const aliases = await this.#aliases(mailbox, address)
    const password = generatePassword(24)
    const created = await provider.createMailbox({
      address,
      password,
      displayName: mailbox.name,
      aliases,
    })
    mailbox.externalId = created.externalId
    await mailbox.save()
    return { username: created.username, password, endpoints: provider.getEndpoints() }
  }

  async #aliases(mailbox: Mailbox, primary: string) {
    const identities = await EmailIdentity.query().where('mailboxId', mailbox.id)
    const aliases = await EmailAlias.query().where('mailboxId', mailbox.id).where('enabled', true)
    return [
      ...new Set([...identities.map((i) => i.address), ...aliases.map((a) => a.address)]),
    ].filter((a) => a !== primary)
  }

  async syncAliases(mailbox: Mailbox) {
    const { provider } = await mailboxProvider(mailbox)
    if (!mailbox.externalId || !provider.setAliases)
      throw new ApiError('mailbox_provider_cannot_provision', 422)
    await provider.setAliases(
      mailbox.externalId,
      await this.#aliases(mailbox, mailbox.externalAddress ?? '')
    )
  }

  async rotateImapPassword(mailbox: Mailbox) {
    const { provider } = await mailboxProvider(mailbox)
    if (!mailbox.externalId || !provider.setMailboxPassword)
      throw new ApiError('mailbox_provider_cannot_provision', 422)
    const password = generatePassword(24)
    await provider.setMailboxPassword(mailbox.externalId, password)
    return { username: mailbox.externalAddress, password, endpoints: provider.getEndpoints() }
  }

  async deprovision(mailbox: Mailbox) {
    if (!mailbox.externalId) return
    const { provider } = await mailboxProvider(mailbox)
    await provider.deleteMailbox?.(mailbox.externalId)
    mailbox.externalId = null
    await mailbox.save()
  }

  /** Imports new messages from an external IMAP mailbox into Relaynest. */
  async sync(mailbox: Mailbox, limit = 100) {
    const { connection, provider } = await mailboxProvider(mailbox)
    if (!provider.fetchMessages) throw new ApiError('mailbox_provider_cannot_sync', 422)
    const folder = mailbox.syncState.folder ?? 'INBOX'
    try {
      const messages = await provider.fetchMessages({
        folder,
        sinceUid: mailbox.syncState.lastUid,
        limit,
      })
      let imported = 0
      for (const m of messages) {
        const { duplicate } = await inbound.persistEnvelope({
          workspaceId: mailbox.workspaceId,
          connectionId: connection.id,
          endpointId: null,
          source: 'imap',
          envelope: {
            externalId: `${mailbox.id}:${folder}:${m.uid}`,
            recipients: [],
            rawMime: m.rawMime,
            receivedAt: m.receivedAt,
          },
          forcedMailboxId: mailbox.id,
        })
        if (!duplicate) imported++
        mailbox.syncState = { ...mailbox.syncState, lastUid: m.uid }
      }
      mailbox.syncState = {
        ...mailbox.syncState,
        folder,
        lastSyncAt: DateTime.now().toISO()!,
        lastError: null,
      }
      await mailbox.save()
      return { imported, fetched: messages.length }
    } catch (error) {
      mailbox.syncState = {
        ...mailbox.syncState,
        lastSyncAt: DateTime.now().toISO()!,
        lastError: (error as Error).message,
      }
      await mailbox.save()
      throw error
    }
  }
}

export default new MailboxesService()
