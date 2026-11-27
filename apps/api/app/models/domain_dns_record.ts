import { DateTime } from 'luxon'
import { column } from '@adonisjs/lucid/orm'
import type { DnsRecordPurpose, DnsRecordStatus } from '@relaynest/shared'
import { AppBaseModel, json } from './base_model.js'

export default class DomainDnsRecord extends AppBaseModel {
  @column()
  declare domainId: string

  @column()
  declare type: 'TXT' | 'CNAME' | 'MX'

  @column()
  declare name: string

  @column()
  declare value: string

  @column()
  declare priority: number | null

  @column()
  declare purpose: DnsRecordPurpose

  /** Who requires the record: a provider key or `relaynest` (DMARC recommendation). */
  @column()
  declare source: string

  @column()
  declare spfMechanism: string | null

  @column()
  declare status: DnsRecordStatus

  @column(json)
  declare observed: string[]

  @column()
  declare suggestedValue: string | null

  @column()
  declare note: string | null

  @column()
  declare required: boolean

  @column.dateTime()
  declare lastCheckedAt: DateTime | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}
