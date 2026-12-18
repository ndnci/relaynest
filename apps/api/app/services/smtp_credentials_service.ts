import env from '#start/env'
import { DateTime } from 'luxon'
import hash from '@adonisjs/core/services/hash'
import nodemailer from 'nodemailer'
import { generatePassword, randomString } from '@relaynest/core'
import type { SmtpAuthResult } from '@relaynest/shared'
import EmailIdentity from '#models/email_identity'
import EmailAlias from '#models/email_alias'
import ProviderConnection from '#models/provider_connection'
import SmtpCredential from '#models/smtp_credential'
import Domain from '#models/domain'
import { instanceFor } from '#services/provider_factory'
import { ApiError } from '#services/api_error'

const DUMMY_HASH_PROMISE = hash.use('argon').make('relaynest-timing-equalizer')

export function gatewayEndpoint() {
  return {
    host: env.get('SMTP_GATEWAY_PUBLIC_HOST') ?? new URL(env.get('PUBLIC_URL')).hostname,
    port: env.get('SMTP_GATEWAY_PUBLIC_PORT', 587),
    security: 'starttls',
    alternatePorts: [{ port: 465, security: 'tls' }],
  }
}

export function presentCredential(c: SmtpCredential) {
  return {
    id: c.id,
    identityId: c.identityId,
    type: c.type,
    name: c.name,
    username: c.username,
    providerConnectionId: c.providerConnectionId,
    externalRef: c.externalRef,
    allowedSenders: c.allowedSenders,
    restriction: c.restriction,
    endpoint: c.endpoint,
    status: c.status,
    rateLimitPerHour: c.rateLimitPerHour,
    lastUsedAt: c.lastUsedAt?.toISO() ?? null,
    lastUsedIp: c.lastUsedIp,
    rotatedAt: c.rotatedAt?.toISO() ?? null,
    revokedAt: c.revokedAt?.toISO() ?? null,
    createdAt: c.createdAt.toISO(),
  }
}

async function allowedSendersFor(identity: EmailIdentity): Promise<string[]> {
  const aliases = await EmailAlias.query()
    .where({ identityId: identity.id, enabled: true })
    .withScopes((s) => s.notExpired())
  return [identity.address, ...aliases.map((a) => a.address)]
}

async function uniqueUsername(identity: EmailIdentity): Promise<string> {
  const taken = await SmtpCredential.query()
    .whereRaw('lower(username) = ?', [identity.address])
    .where({ type: 'gateway', status: 'active' })
    .first()
  if (!taken) return identity.address
  const [local, domain] = identity.address.split('@')
  return `${local}.${randomString(6, 'abcdefghijkmnpqrstuvwxyz23456789')}@${domain}`
}

export class SmtpCredentialsService {
  async createGateway(identity: EmailIdentity, input: { name: string; rateLimitPerHour?: number }) {
    if (!identity.canSend) throw new ApiError('identity_cannot_send', 422)
    const password = generatePassword(32)
    const credential = await SmtpCredential.create({
      workspaceId: identity.workspaceId,
      identityId: identity.id,
      type: 'gateway',
      name: input.name,
      username: await uniqueUsername(identity),
      passwordHash: await hash.use('argon').make(password),
      allowedSenders: await allowedSendersFor(identity),
      restriction: { enforcedBy: 'relaynest-smtp-gateway' },
      endpoint: gatewayEndpoint(),
      status: 'active',
      rateLimitPerHour: input.rateLimitPerHour ?? 500,
    })
    return { credential, password }
  }

  /** Provisions provider-native SMTP credentials scoped to the identity (e.g. SES IAM user). */
  async createNative(
    identity: EmailIdentity,
    input: { name: string; providerConnectionId?: string }
  ) {
    if (!identity.canSend) throw new ApiError('identity_cannot_send', 422)
    const domain = await Domain.findOrFail(identity.domainId)
    const connectionId =
      input.providerConnectionId ?? identity.sendingProviderId ?? domain.emailProviderId
    const connection = connectionId
      ? await ProviderConnection.query()
          .where({ id: connectionId, workspaceId: identity.workspaceId, kind: 'email' })
          .first()
      : null
    if (!connection) throw new ApiError('provider_not_found', 404)
    const provider = await instanceFor(connection as ProviderConnection & { kind: 'email' })
    if (!provider.capabilities.supportsScopedSmtpCredentials || !provider.smtp) {
      throw new ApiError('provider_no_scoped_smtp', 422, { provider: connection.name })
    }
    const allowed = await allowedSendersFor(identity)
    const result = await provider.smtp.provisionScopedCredential({
      credentialName: `${identity.address.replace('@', '-at-')}-${randomString(4).toLowerCase()}`,
      allowedFromAddresses: allowed,
      identityDomain: domain.name,
    })
    const credential = await SmtpCredential.create({
      workspaceId: identity.workspaceId,
      identityId: identity.id,
      type: 'native',
      name: input.name,
      username: result.username,
      passwordHash: null,
      providerConnectionId: connection.id,
      externalRef: result.externalRef,
      allowedSenders: allowed,
      restriction: result.restriction,
      endpoint: { ...result.endpoint },
      status: 'active',
      rateLimitPerHour: 0,
    })
    return { credential, password: result.password }
  }

  async rotate(credential: SmtpCredential) {
    if (credential.status !== 'active') throw new ApiError('smtp_credential_revoked', 409)
    let password: string
    if (credential.type === 'gateway') {
      password = generatePassword(32)
      credential.passwordHash = await hash.use('argon').make(password)
    } else {
      const connection = await ProviderConnection.findOrFail(credential.providerConnectionId)
      const provider = await instanceFor(connection as ProviderConnection & { kind: 'email' })
      if (!provider.smtp)
        throw new ApiError('provider_no_scoped_smtp', 422, { provider: connection.name })
      const result = await provider.smtp.rotateScopedCredential(credential.externalRef!)
      credential.username = result.username
      password = result.password
    }
    credential.rotatedAt = DateTime.now()
    await credential.save()
    return { credential, password }
  }

  async revoke(credential: SmtpCredential) {
    if (credential.status === 'revoked') return credential
    if (credential.type === 'native' && credential.providerConnectionId && credential.externalRef) {
      const connection = await ProviderConnection.findOrFail(credential.providerConnectionId)
      const provider = await instanceFor(connection as ProviderConnection & { kind: 'email' })
      await provider.smtp?.revokeScopedCredential(credential.externalRef)
    }
    credential.merge({ status: 'revoked', revokedAt: DateTime.now(), passwordHash: null })
    await credential.save()
    return credential
  }

  /**
   * Gateway authentication. Constant-time behaviour: a dummy hash is verified
   * when the username is unknown so timing does not reveal valid usernames.
   */
  async authenticate(
    username: string,
    password: string,
    ip: string | null
  ): Promise<SmtpAuthResult | null> {
    const credential = await SmtpCredential.query()
      .whereRaw('lower(username) = ?', [username.trim().toLowerCase()])
      .where({ type: 'gateway', status: 'active' })
      .first()
    if (!credential?.passwordHash) {
      await hash.use('argon').verify(await DUMMY_HASH_PROMISE, password)
      return null
    }
    if (!(await hash.use('argon').verify(credential.passwordHash, password))) return null
    const identity = await EmailIdentity.find(credential.identityId)
    if (!identity || !identity.canSend) return null
    credential.lastUsedAt = DateTime.now()
    credential.lastUsedIp = ip
    // Refresh allowed senders from the identity and its aliases on every login.
    credential.allowedSenders = await allowedSendersFor(identity)
    await credential.save()
    return {
      credentialId: credential.id,
      workspaceId: credential.workspaceId,
      allowedSenders: credential.allowedSenders,
      rateLimitPerHour: credential.rateLimitPerHour,
      maxMessageBytes: env.get('MAX_MESSAGE_BYTES', 26214400),
    }
  }

  /** Real SMTP AUTH test against the gateway (gateway credentials) using the provided password. */
  async testLogin(credential: SmtpCredential, password: string) {
    const internal = env.get('SMTP_GATEWAY_INTERNAL_URL')
    const endpoint = credential.type === 'gateway' && internal ? new URL(internal) : null
    const host = endpoint?.hostname ?? credential.endpoint.host
    const port = endpoint ? Number(endpoint.port || 587) : credential.endpoint.port
    if (!host || !port) throw new ApiError('smtp_endpoint_unknown', 422)
    const transport = nodemailer.createTransport({
      host,
      port,
      secure: port === 465 || port === 2465,
      requireTLS: !(port === 465 || port === 2465),
      auth: { user: credential.username, pass: password },
      tls: { rejectUnauthorized: !endpoint },
      connectionTimeout: 10000,
    })
    const started = Date.now()
    try {
      await transport.verify()
      return { ok: true, latencyMs: Date.now() - started, host, port }
    } catch (error) {
      return {
        ok: false,
        latencyMs: Date.now() - started,
        host,
        port,
        message: (error as Error).message,
      }
    } finally {
      transport.close()
    }
  }
}

export default new SmtpCredentialsService()
