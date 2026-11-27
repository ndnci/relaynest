import { DateTime } from 'luxon'
import { belongsTo, column, hasMany } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany } from '@adonisjs/lucid/types/relations'
import type { DomainStatus } from '@relaynest/shared'
import type { DomainDiagnostics } from '@relaynest/core'
import { AppBaseModel, json } from './base_model.js'
import DomainDnsRecord from './domain_dns_record.js'
import ProviderConnection from './provider_connection.js'

export default class Domain extends AppBaseModel {
  @column()
  declare workspaceId: string

  @column()
  declare name: string

  @column()
  declare isSubdomain: boolean

  @column()
  declare emailProviderId: string | null

  @column()
  declare receivingProviderId: string | null

  @column()
  declare dnsProviderId: string | null

  @column()
  declare status: DomainStatus

  @column()
  declare providerDomainId: string | null

  @column()
  declare receivingProviderDomainId: string | null

  @column()
  declare mailFromDomain: string | null

  @column()
  declare receivingEnabled: boolean

  @column()
  declare catchAllEnabled: boolean

  @column()
  declare catchAllMailboxId: string | null

  @column(json)
  declare diagnostics: DomainDiagnostics | null

  @column(json)
  declare providerDetails: Record<string, unknown>

  @column.dateTime()
  declare lastCheckedAt: DateTime | null

  @column.dateTime()
  declare verifiedAt: DateTime | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  @hasMany(() => DomainDnsRecord)
  declare dnsRecords: HasMany<typeof DomainDnsRecord>

  @belongsTo(() => ProviderConnection, { foreignKey: 'emailProviderId' })
  declare emailProvider: BelongsTo<typeof ProviderConnection>

  @belongsTo(() => ProviderConnection, { foreignKey: 'receivingProviderId' })
  declare receivingProvider: BelongsTo<typeof ProviderConnection>

  @belongsTo(() => ProviderConnection, { foreignKey: 'dnsProviderId' })
  declare dnsProvider: BelongsTo<typeof ProviderConnection>
}
