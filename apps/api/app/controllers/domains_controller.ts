import type { HttpContext } from '@adonisjs/core/http'
import Domain from '#models/domain'
import DomainDnsRecord from '#models/domain_dns_record'
import ProviderConnection from '#models/provider_connection'
import domains from '#services/domains_service'
import identities from '#services/identities_service'
import { findInWorkspace } from '#services/scoped'
import { auditFromContext } from '#services/audit'
import { ApiError } from '#services/api_error'
import {
  dnsApplyValidator,
  domainCreateValidator,
  domainDiagnoseValidator,
  domainUpdateValidator,
  inboundConfigureValidator,
} from '#validators/common'

function presentRecord(r: DomainDnsRecord) {
  return {
    id: r.id,
    type: r.type,
    name: r.name,
    value: r.value,
    priority: r.priority,
    purpose: r.purpose,
    source: r.source,
    status: r.status,
    observed: r.observed,
    suggestedValue: r.suggestedValue,
    note: r.note,
    required: r.required,
    spfMechanism: r.spfMechanism,
    lastCheckedAt: r.lastCheckedAt?.toISO() ?? null,
  }
}

export function presentDomain(d: Domain, records?: DomainDnsRecord[]) {
  return {
    id: d.id,
    name: d.name,
    isSubdomain: d.isSubdomain,
    status: d.status,
    emailProviderId: d.emailProviderId,
    receivingProviderId: d.receivingProviderId,
    dnsProviderId: d.dnsProviderId,
    providerDomainId: d.providerDomainId,
    mailFromDomain: d.mailFromDomain,
    receivingEnabled: d.receivingEnabled,
    catchAllEnabled: d.catchAllEnabled,
    catchAllMailboxId: d.catchAllMailboxId,
    diagnostics: d.diagnostics,
    providerDetails: d.providerDetails,
    lastCheckedAt: d.lastCheckedAt?.toISO() ?? null,
    verifiedAt: d.verifiedAt?.toISO() ?? null,
    createdAt: d.createdAt.toISO(),
    records: records?.map(presentRecord),
  }
}

export default class DomainsController {
  async index(ctx: HttpContext) {
    ctx.permissions.require('domains:read')
    const rows = await Domain.query()
      .where('workspaceId', ctx.principal!.workspaceId)
      .orderBy('name')
    return rows.map((d) => presentDomain(d))
  }

  async diagnose(ctx: HttpContext) {
    ctx.permissions.require('domains:read')
    const { name, count } = await ctx.request.validateUsing(domainDiagnoseValidator)
    return domains.diagnose(name, count)
  }

  async suggest(ctx: HttpContext) {
    ctx.permissions.require('domains:read')
    const { name, count } = await ctx.request.validateUsing(domainDiagnoseValidator)
    return domains.suggest(name, count)
  }

  async store(ctx: HttpContext) {
    ctx.permissions.requireAdmin('domains:write')
    const data = await ctx.request.validateUsing(domainCreateValidator)
    const domain = await domains.create(ctx.principal!.workspaceId, data)
    await auditFromContext(
      ctx,
      'domain.create',
      { type: 'domain', id: domain.id },
      { name: domain.name }
    )
    const records = await DomainDnsRecord.query().where('domainId', domain.id)
    return ctx.response.created(presentDomain(domain, records))
  }

  async show(ctx: HttpContext) {
    ctx.permissions.require('domains:read')
    const domain = await findInWorkspace(
      Domain,
      ctx.params.id,
      ctx.principal!.workspaceId,
      'domain'
    )
    const records = await DomainDnsRecord.query().where('domainId', domain.id).orderBy('purpose')
    return presentDomain(domain, records)
  }

  async update(ctx: HttpContext) {
    ctx.permissions.requireAdmin('domains:write')
    const domain = await findInWorkspace(
      Domain,
      ctx.params.id,
      ctx.principal!.workspaceId,
      'domain'
    )
    const data = await ctx.request.validateUsing(domainUpdateValidator)
    if (data.dnsProviderId !== undefined) {
      if (data.dnsProviderId)
        await findInWorkspace(
          ProviderConnection,
          data.dnsProviderId,
          ctx.principal!.workspaceId,
          'provider'
        )
      domain.dnsProviderId = data.dnsProviderId
      await domain.save()
    }
    if (data.catchAllEnabled !== undefined)
      await identities.setCatchAll(
        domain,
        data.catchAllEnabled,
        data.catchAllMailboxId ?? domain.catchAllMailboxId
      )
    await auditFromContext(ctx, 'domain.update', { type: 'domain', id: domain.id }, data)
    return presentDomain(domain)
  }

  async destroy(ctx: HttpContext) {
    ctx.permissions.requireAdmin('domains:write')
    const domain = await findInWorkspace(
      Domain,
      ctx.params.id,
      ctx.principal!.workspaceId,
      'domain'
    )
    await domains.remove(domain, ctx.request.input('removeAtProvider') === 'true')
    await auditFromContext(
      ctx,
      'domain.delete',
      { type: 'domain', id: domain.id },
      { name: domain.name }
    )
    return ctx.response.noContent()
  }

  async check(ctx: HttpContext) {
    ctx.permissions.require('domains:read')
    const domain = await findInWorkspace(
      Domain,
      ctx.params.id,
      ctx.principal!.workspaceId,
      'domain'
    )
    await domains.check(domain)
    const records = await DomainDnsRecord.query().where('domainId', domain.id).orderBy('purpose')
    return presentDomain(domain, records)
  }

  async refresh(ctx: HttpContext) {
    ctx.permissions.requireAdmin('domains:write')
    const domain = await findInWorkspace(
      Domain,
      ctx.params.id,
      ctx.principal!.workspaceId,
      'domain'
    )
    await domains.registerWithProviders(domain)
    const records = await DomainDnsRecord.query().where('domainId', domain.id).orderBy('purpose')
    return presentDomain(domain, records)
  }

  async rediagnose(ctx: HttpContext) {
    ctx.permissions.require('domains:read')
    const domain = await findInWorkspace(
      Domain,
      ctx.params.id,
      ctx.principal!.workspaceId,
      'domain'
    )
    const result = await domains.diagnose(domain.name)
    domain.diagnostics = result.diagnostics
    await domain.save()
    return result
  }

  /** Dry run of DNS changes at the connected DNS provider. */
  async dnsPlan(ctx: HttpContext) {
    ctx.permissions.require('domains:read')
    const domain = await findInWorkspace(
      Domain,
      ctx.params.id,
      ctx.principal!.workspaceId,
      'domain'
    )
    return domains.dnsPlan(domain)
  }

  /** Applies selected DNS records; requires `confirm: true`. Existing records are never overwritten. */
  async dnsApply(ctx: HttpContext) {
    ctx.permissions.requireAdmin('domains:write')
    const domain = await findInWorkspace(
      Domain,
      ctx.params.id,
      ctx.principal!.workspaceId,
      'domain'
    )
    const { recordIds } = await ctx.request.validateUsing(dnsApplyValidator)
    if (!domain.dnsProviderId) throw new ApiError('domain_no_dns_provider', 422)
    const result = await domains.dnsApply(domain, recordIds)
    await auditFromContext(ctx, 'domain.dns.apply', { type: 'domain', id: domain.id }, result)
    return result
  }

  async configureInbound(ctx: HttpContext) {
    ctx.permissions.requireAdmin('domains:write')
    const domain = await findInWorkspace(
      Domain,
      ctx.params.id,
      ctx.principal!.workspaceId,
      'domain'
    )
    const { providerSecret } = await ctx.request.validateUsing(inboundConfigureValidator)
    const result = await domains.configureInbound(domain, providerSecret)
    await auditFromContext(ctx, 'domain.inbound.configure', { type: 'domain', id: domain.id })
    return result
  }
}
