import { DateTime } from 'luxon'
import { belongsTo, column } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import type { WorkspaceRole } from '@relaynest/shared'
import { AppBaseModel } from './base_model.js'
import User from './user.js'
import Workspace from './workspace.js'

export default class WorkspaceMember extends AppBaseModel {
  @column()
  declare workspaceId: string

  @column()
  declare userId: string

  @column()
  declare role: WorkspaceRole

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  @belongsTo(() => User)
  declare user: BelongsTo<typeof User>

  @belongsTo(() => Workspace)
  declare workspace: BelongsTo<typeof Workspace>
}
