import { DateTime } from 'luxon'
import { belongsTo, column } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import type { IdentityMode } from '@relaynest/shared'
import { AppBaseModel } from './base_model.js'
import Domain from './domain.js'
import Mailbox from './mailbox.js'

/** A virtual address that can send and/or receive. Not a mailbox. */
export default class EmailIdentity extends AppBaseModel {
  @column()
  declare workspaceId: string

  @column()
  declare domainId: string

  @column()
  declare address: string

  @column()
  declare displayName: string | null

  @column()
  declare mode: IdentityMode

  @column()
  declare mailboxId: string | null

  @column()
  declare sendingProviderId: string | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  @belongsTo(() => Domain)
  declare domain: BelongsTo<typeof Domain>

  @belongsTo(() => Mailbox)
  declare mailbox: BelongsTo<typeof Mailbox>

  get canSend() {
    return this.mode === 'send_receive' || this.mode === 'send_only'
  }

  get canReceive() {
    return this.mode === 'send_receive' || this.mode === 'receive_only'
  }
}
