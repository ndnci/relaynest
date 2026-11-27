import type { HttpContext } from '@adonisjs/core/http'
import type { ProviderKind } from '@relaynest/shared'
import ProviderConnection from '#models/provider_connection'
import Domain from '#models/domain'
import WebhookEndpoint from '#models/webhook_endpoint'
import providers, { presentConnection } from '#services/providers_service'
import { instanceFor } from '#services/provider_factory'
import {
  ensureEndpoint,
  presentEndpoint,
  setProviderSecret,
} from '#services/webhook_endpoints_service'
import { findInWorkspace } from '#services/scoped'
import { auditFromContext } from '#services/audit'
import { ApiError } from '#services/api_error'
import {
  endpointSecretValidator,
  infrastructureValidator,
  providerCreateValidator,
  providerTestDraftValidator,
  providerUpdateValidator,
} from '#validators/common'

export default class ProvidersController {
  async definitions(ctx: HttpContext) {
    ctx.permissions.require('providers:read')
    return providers.definitions(ctx.request.input('kind') as ProviderKind | undefined)
  }

  async index(ctx: HttpContext) {
    ctx.permissions.require('providers:read')
    const kind = ctx.request.input('kind')
    const query = ProviderConnection.query()
      .where('workspaceId', ctx.principal!.workspaceId)
      .orderBy('kind')
      .orderBy('name')
    if (kind) query.where('kind', kind)
    return (await query).map(presentConnection)
  }

  async show(ctx: HttpContext) {
    ctx.permissions.require('providers:read')
    const connection = await findInWorkspace(
      ProviderConnection,
      ctx.params.id,
      ctx.principal!.workspaceId,
      'provider'
    )
    const endpoints = await WebhookEndpoint.query().where('providerConnectionId', connection.id)
    return { ...presentConnection(connection), endpoints: endpoints.map((e) => presentEndpoint(e)) }
  }

  async store(ctx: HttpContext) {
    ctx.permissions.requireAdmin('providers:manage')
    const data = await ctx.request.validateUsing(providerCreateValidator)
    const connection = await providers.create(ctx.principal!.workspaceId, data)
    await providers.refreshCapabilities(connection)
    await auditFromContext(
      ctx,
      'provider.create',
      { type: 'provider', id: connection.id },
      { kind: data.kind, providerKey: data.providerKey }
    )
    return ctx.response.created(presentConnection(connection))
  }

  async update(ctx: HttpContext) {
    ctx.permissions.requireAdmin('providers:manage')
    const connection = await findInWorkspace(
      ProviderConnection,
      ctx.params.id,
      ctx.principal!.workspaceId,
      'provider'
    )
    const data = await ctx.request.validateUsing(providerUpdateValidator)
    await providers.update(connection, data)
    await providers.refreshCapabilities(connection)
    await auditFromContext(
      ctx,
      'provider.update',
      { type: 'provider', id: connection.id },
      { fields: Object.keys(data.config ?? {}) }
    )
    return presentConnection(connection)
  }

  async destroy(ctx: HttpContext) {
    ctx.permissions.requireAdmin('providers:manage')
    const connection = await findInWorkspace(
      ProviderConnection,
      ctx.params.id,
      ctx.principal!.workspaceId,
      'provider'
    )
    await providers.remove(connection)
    await auditFromContext(ctx, 'provider.delete', { type: 'provider', id: connection.id })
    return ctx.response.noContent()
  }

  async test(ctx: HttpContext) {
    ctx.permissions.require('providers:read')
    const connection = await findInWorkspace(
      ProviderConnection,
      ctx.params.id,
      ctx.principal!.workspaceId,
      'provider'
    )
    const result = await providers.test(connection)
    await auditFromContext(
      ctx,
      'provider.test',
      { type: 'provider', id: connection.id },
      { ok: result.ok }
    )
    return { ...result, connection: presentConnection(connection) }
  }

  async testDraft(ctx: HttpContext) {
    ctx.permissions.requireAdmin('providers:manage')
    const data = await ctx.request.validateUsing(providerTestDraftValidator)
    return providers.testDraft(data.kind, data.providerKey, data.config)
  }

  async statistics(ctx: HttpContext) {
    ctx.permissions.require('providers:read')
    const connection = await findInWorkspace(
      ProviderConnection,
      ctx.params.id,
      ctx.principal!.workspaceId,
      'provider'
    )
    const provider = await providers.emailInstance(connection)
    if (!provider.statistics)
      throw new ApiError('provider_no_statistics', 422, { provider: connection.name })
    const [quota, statistics] = await Promise.all([
      provider.statistics.getSendingQuota(),
      provider.statistics.getSendingStatistics(),
    ])
    return { quota, statistics }
  }

  async #infraInput(ctx: HttpContext) {
    const connection = await findInWorkspace(
      ProviderConnection,
      ctx.params.id,
      ctx.principal!.workspaceId,
      'provider'
    )
    const data = await ctx.request.validateUsing(infrastructureValidator)
    const domains = await Domain.query()
      .where('workspaceId', ctx.principal!.workspaceId)
      .whereIn('id', data.domainIds)
    if (domains.length !== data.domainIds.length) throw ApiError.notFound('domain')
    const provider = await providers.emailInstance(connection)
    if (!provider.infrastructure)
      throw new ApiError('provider_no_infrastructure', 422, { provider: connection.name })
    return {
      connection,
      provider,
      data,
      input: {
        domains: domains.map((d) => d.name),
        namePrefix: `relaynest-${ctx.principal!.workspaceId.slice(0, 8)}`,
      },
    }
  }

  /** Dry run: lists the AWS resources that would be created or reused, including billable ones. */
  async infrastructurePlan(ctx: HttpContext) {
    ctx.permissions.requireAdmin('providers:manage')
    const { provider, input } = await this.#infraInput(ctx)
    return provider.infrastructure!.planInboundInfrastructure(input)
  }

  /** Applies the plan only with explicit confirmation, then records the created resources. */
  async infrastructureApply(ctx: HttpContext) {
    ctx.permissions.requireAdmin('providers:manage')
    const { connection, provider, data, input } = await this.#infraInput(ctx)
    if (data.confirm !== true) throw new ApiError('confirmation_required', 422)
    const result = await provider.infrastructure!.applyInboundInfrastructure(input)
    connection.resources = { ...connection.resources, ...result.resources }
    // Wire the created queue and bucket into the connection configuration.
    const config = {
      ...connection.config,
      receivingEnabled: true,
      ingressBucket: result.resources.ingressBucket,
      sqsQueueUrl: result.resources.sqsQueueUrl,
      configurationSetName: result.resources.configurationSetName,
    }
    await providers.update(connection, { config })
    await providers.refreshCapabilities(connection)
    await auditFromContext(
      ctx,
      'provider.infrastructure.apply',
      { type: 'provider', id: connection.id },
      { resources: result.resources }
    )
    return result
  }

  async zones(ctx: HttpContext) {
    ctx.permissions.require('providers:read')
    const connection = await findInWorkspace(
      ProviderConnection,
      ctx.params.id,
      ctx.principal!.workspaceId,
      'provider'
    )
    if (connection.kind !== 'dns') throw new ApiError('provider_wrong_kind', 422)
    const dns = await instanceFor(connection as ProviderConnection & { kind: 'dns' })
    return dns.listZones()
  }

  async createEndpoint(ctx: HttpContext) {
    ctx.permissions.requireAdmin('providers:manage')
    const connection = await findInWorkspace(
      ProviderConnection,
      ctx.params.id,
      ctx.principal!.workspaceId,
      'provider'
    )
    const purpose = ctx.params.purpose === 'events' ? 'events' : 'inbound'
    const endpoint = await ensureEndpoint(connection, purpose)
    await auditFromContext(ctx, 'webhook.endpoint.create', {
      type: 'webhook_endpoint',
      id: endpoint.id,
    })
    return presentEndpoint(endpoint, true)
  }

  async revealEndpoint(ctx: HttpContext) {
    ctx.permissions.requireAdmin('providers:manage')
    const endpoint = await findInWorkspace(
      WebhookEndpoint,
      ctx.params.endpointId,
      ctx.principal!.workspaceId,
      'webhook_endpoint'
    )
    await auditFromContext(ctx, 'webhook.endpoint.reveal', {
      type: 'webhook_endpoint',
      id: endpoint.id,
    })
    return presentEndpoint(endpoint, true)
  }

  async setEndpointSecret(ctx: HttpContext) {
    ctx.permissions.requireAdmin('providers:manage')
    const endpoint = await findInWorkspace(
      WebhookEndpoint,
      ctx.params.endpointId,
      ctx.principal!.workspaceId,
      'webhook_endpoint'
    )
    const { secret } = await ctx.request.validateUsing(endpointSecretValidator)
    await setProviderSecret(endpoint, secret)
    await auditFromContext(ctx, 'webhook.endpoint.secret', {
      type: 'webhook_endpoint',
      id: endpoint.id,
    })
    return presentEndpoint(endpoint)
  }
}
