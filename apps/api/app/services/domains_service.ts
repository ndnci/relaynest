import { DateTime } from 'luxon'
import db from '@adonisjs/lucid/services/db'
import {
  checkRequiredRecord,
  diagnoseDomain,
  mergeSpf,
  findSpfRecords,
  normalizeDomain,
  suggestSubdomains,
  type DomainDiagnostics,
  type SubdomainSuggestion,
} from '@relaynest/core'
import type { DnsRecordInput, RequiredDnsRecord } from '@relaynest/provider-contracts'
import Domain from '#models/domain'
import DomainDnsRecord from '#models/domain_dns_record'
import ProviderConnection from '#models/provider_connection'
import { dnsLookup } from '#services/dns_lookup'
import { instanceFor } from '#services/provider_factory'
import { ensureEndpoint, setProviderSecret } from '#services/webhook_endpoints_service'
import { webhookUrl } from '#services/webhook_urls'
import { endpointSecret } from '#services/webhook_endpoints_service'
import { ApiError } from '#services/api_error'

export interface DiagnoseResult {
  diagnostics: DomainDiagnostics
  suggestions: SubdomainSuggestion[]
}

export interface CreateDomainInput {
  name: string
  emailProviderId?: string | null
  receivingProviderId?: string | null
  dnsProviderId?: string | null
  mailFromSubdomain?: string | null
  receivingEnabled: boolean
  acknowledgeExistingMx?: boolean
}

export interface DnsPlanItem {
  recordId: string
  action: 'create' | 'merge_spf' | 'none' | 'conflict' | 'manual'
  record: { type: string; name: string; value: string; priority?: number | null }
  existing: Array<{ id: string; type: string; value: string; priority?: number }>
  reason?: string
}

async function connectionFor(workspaceId: string, id: string | null | undefined, kind: string) {
  if (!id) return null
  const connection = await ProviderConnection.query().where({ id, workspaceId, kind }).first()
  if (!connection) throw new ApiError('provider_not_found', 404)
  return connection
}

export class DomainsService {
  async diagnose(rawName: string, suggestionCount = 3): Promise<DiagnoseResult> {
    const name = normalizeDomain(rawName)
    if (!name) throw new ApiError('domain_invalid', 422)
    const diagnostics = await diagnoseDomain(name, dnsLookup)
    const suggestions =
      diagnostics.hasExistingMailService || !diagnostics.isSubdomain
        ? await suggestSubdomains(name, dnsLookup, suggestionCount)
        : []
    return { diagnostics, suggestions }
  }

  async suggest(rawName: string, count = 3) {
    const name = normalizeDomain(rawName)
    if (!name) throw new ApiError('domain_invalid', 422)
    return suggestSubdomains(name, dnsLookup, Math.min(Math.max(count, 1), 10))
  }

  async create(workspaceId: string, input: CreateDomainInput): Promise<Domain> {
    const name = normalizeDomain(input.name)
    if (!name) throw new ApiError('domain_invalid', 422)
    if (await Domain.query().where({ workspaceId, name }).first())
      throw new ApiError('domain_exists', 409)
    const emailProvider = await connectionFor(workspaceId, input.emailProviderId, 'email')
    const receivingProvider = await connectionFor(
      workspaceId,
      input.receivingProviderId ?? (input.receivingEnabled ? input.emailProviderId : null),
      'email'
    )
    await connectionFor(workspaceId, input.dnsProviderId, 'dns')

    const { diagnostics, suggestions } = await this.diagnose(name)
    // Never silently take over a domain that already receives mail.
    if (
      input.receivingEnabled &&
      diagnostics.hasExistingMailService &&
      !input.acknowledgeExistingMx
    ) {
      throw new ApiError('domain_existing_mx', 409, { domain: name }, { diagnostics, suggestions })
    }

    const mailFromDomain = input.mailFromSubdomain
      ? `${input.mailFromSubdomain.replace(/\.$/, '')}.${name}`
      : null
    const domain = await Domain.create({
      workspaceId,
      name,
      isSubdomain: diagnostics.isSubdomain,
      emailProviderId: emailProvider?.id ?? null,
      receivingProviderId: input.receivingEnabled ? (receivingProvider?.id ?? null) : null,
      dnsProviderId: input.dnsProviderId ?? null,
      status: 'pending',
      mailFromDomain,
      receivingEnabled: input.receivingEnabled,
      catchAllEnabled: false,
      diagnostics,
      providerDetails: {},
    })
    await this.registerWithProviders(domain)
    return domain
  }

  /** Registers the domain with its providers and stores the DNS records they require. */
  async registerWithProviders(domain: Domain) {
    const records: Array<RequiredDnsRecord & { source: string; required: boolean }> = []
    if (domain.emailProviderId) {
      const connection = await ProviderConnection.findOrFail(domain.emailProviderId)
      const provider = await instanceFor(connection as ProviderConnection & { kind: 'email' })
      if (provider.domains) {
        const registration = domain.providerDomainId
          ? await provider.domains.getDomain(domain.name, domain.providerDomainId)
          : await provider.domains.registerDomain(domain.name, {
              mailFromDomain: domain.mailFromDomain ?? undefined,
              enableReceiving:
                domain.receivingEnabled && domain.receivingProviderId === domain.emailProviderId,
            })
        domain.providerDomainId = registration.providerDomainId
        domain.providerDetails = { ...domain.providerDetails, sending: registration.details ?? {} }
        if (registration.status === 'verified' && !domain.verifiedAt)
          domain.verifiedAt = DateTime.now()
        records.push(
          ...registration.records.map((r) => ({
            ...r,
            source: connection.providerKey,
            required: r.purpose !== 'tracking',
          }))
        )
      }
    }
    if (domain.receivingEnabled && domain.receivingProviderId) {
      const connection = await ProviderConnection.findOrFail(domain.receivingProviderId)
      const provider = await instanceFor(connection as ProviderConnection & { kind: 'email' })
      if (!provider.receiving)
        throw new ApiError('provider_cannot_receive', 422, { provider: connection.name })
      for (const r of provider.receiving.requiredInboundDnsRecords(domain.name)) {
        if (!records.some((x) => x.type === r.type && x.name === r.name && x.value === r.value))
          records.push({ ...r, source: connection.providerKey, required: true })
      }
    }
    records.push({
      type: 'TXT',
      name: `_dmarc.${domain.name}`,
      value: 'v=DMARC1; p=none; adkim=r; aspf=r',
      purpose: 'dmarc',
      source: 'relaynest',
      required: false,
      note: 'Recommended. Tighten to p=quarantine or p=reject once all senders are authenticated.',
    })

    await db.transaction(async (trx) => {
      domain.useTransaction(trx)
      await domain.save()
      await DomainDnsRecord.query({ client: trx }).where('domainId', domain.id).delete()
      for (const r of records) {
        await DomainDnsRecord.create(
          {
            domainId: domain.id,
            type: r.type,
            name: r.name,
            value: r.value,
            priority: r.priority ?? null,
            purpose: r.purpose,
            source: r.source,
            spfMechanism: r.spfMechanism ?? null,
            status: 'pending',
            observed: [],
            note: r.note ?? null,
            required: r.required,
          },
          { client: trx }
        )
      }
    })
  }

  /** Checks public DNS and provider verification; updates statuses. */
  async check(domain: Domain): Promise<Domain> {
    const records = await DomainDnsRecord.query().where('domainId', domain.id)
    for (const record of records) {
      const result = await checkRequiredRecord(
        {
          type: record.type,
          name: record.name,
          value: record.value,
          priority: record.priority ?? undefined,
          purpose: record.purpose as RequiredDnsRecord['purpose'],
          spfMechanism: record.spfMechanism ?? undefined,
        },
        dnsLookup
      )
      record.merge({
        status: result.status,
        observed: result.observed,
        suggestedValue: result.suggestedValue ?? null,
        lastCheckedAt: DateTime.now(),
      })
      await record.save()
    }
    let providerStatus: 'pending' | 'verified' | 'failed' = 'verified'
    if (domain.emailProviderId && domain.providerDomainId) {
      const connection = await ProviderConnection.findOrFail(domain.emailProviderId)
      const provider = await instanceFor(connection as ProviderConnection & { kind: 'email' })
      if (provider.domains) {
        const registration = await provider.domains.verifyDomain(
          domain.name,
          domain.providerDomainId
        )
        providerStatus = registration.status
        domain.providerDetails = { ...domain.providerDetails, sending: registration.details ?? {} }
      }
    }
    const requiredOk = records.filter((r) => r.required).every((r) => r.status === 'valid')
    domain.status =
      providerStatus === 'failed'
        ? 'failed'
        : providerStatus === 'verified' && requiredOk
          ? 'verified'
          : 'verifying'
    if (domain.status === 'verified' && !domain.verifiedAt) domain.verifiedAt = DateTime.now()
    domain.lastCheckedAt = DateTime.now()
    await domain.save()
    return domain
  }

  /**
   * Computes what the connected DNS provider would change. Existing records are
   * never overwritten or deleted; SPF additions are merged into the existing record.
   */
  async dnsPlan(
    domain: Domain
  ): Promise<{ zone: string | null; items: DnsPlanItem[]; readOnly: boolean }> {
    if (!domain.dnsProviderId) throw new ApiError('domain_no_dns_provider', 422)
    const connection = await ProviderConnection.findOrFail(domain.dnsProviderId)
    const dns = await instanceFor(connection as ProviderConnection & { kind: 'dns' })
    const zone = await dns.findZone(domain.name)
    const records = await DomainDnsRecord.query().where('domainId', domain.id).orderBy('purpose')
    const items: DnsPlanItem[] = []
    for (const record of records) {
      const base = {
        recordId: record.id,
        record: {
          type: record.type,
          name: record.name,
          value: record.value,
          priority: record.priority,
        },
      }
      if (!zone || !dns.capabilities.canWriteRecords) {
        items.push({
          ...base,
          action: 'manual',
          existing: [],
          reason: zone ? 'read_only' : 'zone_not_found',
        })
        continue
      }
      const existing = (await dns.listRecords(zone, record.name)).filter(
        (r) => r.type === record.type || (record.type === 'CNAME' && r.type !== 'MX')
      )
      const existingOut = existing.map((r) => ({
        id: r.id,
        type: r.type,
        value: r.value,
        priority: r.priority,
      }))
      if (record.purpose === 'spf' || record.purpose === 'mail_from_spf') {
        const spf = findSpfRecords(existing.filter((r) => r.type === 'TXT').map((r) => r.value))
        if (spf.length > 1)
          items.push({ ...base, action: 'conflict', existing: existingOut, reason: 'multiple_spf' })
        else if (spf.length === 0) items.push({ ...base, action: 'create', existing: existingOut })
        else {
          const merged = mergeSpf(spf[0]!, record.spfMechanism ? [record.spfMechanism] : [])
          items.push(
            merged.changed
              ? {
                  ...base,
                  action: 'merge_spf',
                  existing: existingOut,
                  record: { ...base.record, value: merged.record },
                }
              : { ...base, action: 'none', existing: existingOut }
          )
        }
        continue
      }
      const same = existing.find(
        (r) =>
          r.type === record.type &&
          r.value.replace(/\.$/, '').toLowerCase() === record.value.replace(/\.$/, '').toLowerCase()
      )
      if (same) items.push({ ...base, action: 'none', existing: existingOut })
      else if (record.type === 'CNAME' && existing.length > 0)
        items.push({ ...base, action: 'conflict', existing: existingOut, reason: 'name_in_use' })
      else if (record.type === 'MX' && existing.some((r) => r.type === 'MX'))
        items.push({ ...base, action: 'conflict', existing: existingOut, reason: 'existing_mx' })
      else items.push({ ...base, action: 'create', existing: existingOut })
    }
    return { zone: zone?.name ?? null, items, readOnly: !dns.capabilities.canWriteRecords }
  }

  /** Applies explicitly confirmed plan items (create / SPF merge only). */
  async dnsApply(
    domain: Domain,
    recordIds: string[]
  ): Promise<{ applied: string[]; skipped: Array<{ recordId: string; reason: string }> }> {
    const plan = await this.dnsPlan(domain)
    const connection = await ProviderConnection.findOrFail(domain.dnsProviderId!)
    const dns = await instanceFor(connection as ProviderConnection & { kind: 'dns' })
    const zone = await dns.findZone(domain.name)
    if (!zone) throw new ApiError('dns_zone_not_found', 404)
    const applied: string[] = []
    const skipped: Array<{ recordId: string; reason: string }> = []
    for (const item of plan.items.filter((i) => recordIds.includes(i.recordId))) {
      const input: DnsRecordInput = {
        type: item.record.type as DnsRecordInput['type'],
        name: item.record.name,
        value: item.record.value,
        priority: item.record.priority ?? undefined,
      }
      if (item.action === 'create') {
        await dns.createRecord(zone, input)
        applied.push(item.recordId)
      } else if (item.action === 'merge_spf') {
        const current = item.existing.find((e) => e.type === 'TXT' && /^v=spf1/i.test(e.value))
        if (!current) skipped.push({ recordId: item.recordId, reason: 'spf_changed' })
        else {
          await dns.updateRecord(zone, current.id, input)
          applied.push(item.recordId)
        }
      } else skipped.push({ recordId: item.recordId, reason: item.action })
    }
    return { applied, skipped }
  }

  /** Configures inbound routing at the receiving provider (webhook providers). */
  async configureInbound(domain: Domain, providerSecret?: string) {
    if (!domain.receivingEnabled || !domain.receivingProviderId)
      throw new ApiError('domain_receiving_disabled', 422)
    const connection = await ProviderConnection.findOrFail(domain.receivingProviderId)
    const provider = await instanceFor(connection as ProviderConnection & { kind: 'email' })
    if (!provider.receiving)
      throw new ApiError('provider_cannot_receive', 422, { provider: connection.name })
    if (provider.receiving.mode === 'queue') {
      return {
        mode: 'queue',
        instructions: [
          'Use the provider infrastructure plan to create the receipt rule, S3 ingress bucket, SNS topic and SQS queue.',
        ],
        notes: [] as string[],
      }
    }
    const endpoint = await ensureEndpoint(connection, 'inbound', domain.id)
    if (providerSecret) await setProviderSecret(endpoint, providerSecret)
    const setup = {
      domain: domain.name,
      webhookUrl: webhookUrl(endpoint),
      webhookSecret: endpointSecret(endpoint),
    }
    if (provider.receiving.configureInboundRoute) {
      const result = await provider.receiving.configureInboundRoute(setup)
      endpoint.externalRef = result.externalRef
      await endpoint.save()
      if (result.providerSecret) await setProviderSecret(endpoint, result.providerSecret)
      return {
        mode: 'webhook',
        endpointId: endpoint.id,
        url: setup.webhookUrl,
        configured: true,
        notes: result.notes ?? [],
        instructions: [] as string[],
      }
    }
    return {
      mode: 'webhook',
      endpointId: endpoint.id,
      url: setup.webhookUrl,
      configured: false,
      notes: [],
      instructions: provider.receiving.inboundSetupInstructions?.(setup) ?? [],
    }
  }

  async remove(domain: Domain, removeAtProvider: boolean) {
    if (removeAtProvider && domain.emailProviderId && domain.providerDomainId) {
      const connection = await ProviderConnection.findOrFail(domain.emailProviderId)
      const provider = await instanceFor(connection as ProviderConnection & { kind: 'email' })
      await provider.domains?.removeDomain?.(domain.name, domain.providerDomainId)
    }
    await domain.delete()
  }
}

export default new DomainsService()
