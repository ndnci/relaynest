import { randomUUID } from 'node:crypto'
import { BaseModel, beforeCreate, column, SnakeCaseNamingStrategy } from '@adonisjs/lucid/orm'
import string from '@adonisjs/core/helpers/string'
import type { LucidRow } from '@adonisjs/lucid/types/model'

/** snake_case columns in PostgreSQL, camelCase keys when serialized. */
class RelaynestNamingStrategy extends SnakeCaseNamingStrategy {
  serializedName(_model: typeof BaseModel, propertyName: string) {
    return string.camelCase(propertyName)
  }
}

/** JSONB column helper: pg returns parsed objects, Lucid must stringify on write. */
export const json = {
  prepare: (value: unknown) =>
    value === undefined ? undefined : value === null ? null : JSON.stringify(value),
  consume: (value: unknown) => (typeof value === 'string' ? JSON.parse(value) : value),
}

export class AppBaseModel extends BaseModel {
  static namingStrategy = new RelaynestNamingStrategy()
  static selfAssignPrimaryKey = true

  @column({ isPrimary: true })
  declare id: string

  @beforeCreate()
  static assignUuid(row: LucidRow & { id?: string }) {
    if (!row.id) row.id = randomUUID()
  }
}
