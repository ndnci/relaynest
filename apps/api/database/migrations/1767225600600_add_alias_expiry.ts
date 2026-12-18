import { BaseSchema } from '@adonisjs/lucid/schema'

/** Temporary addresses: an alias with an expiry receives nothing once it has passed. */
export default class extends BaseSchema {
  async up() {
    this.schema.alterTable('email_aliases', (t) => {
      t.timestamp('expires_at', { useTz: true }).nullable()
    })
    this.schema.raw(
      'CREATE INDEX email_aliases_expires_at_index ON email_aliases (expires_at) WHERE expires_at IS NOT NULL'
    )
  }

  async down() {
    this.schema.raw('DROP INDEX IF EXISTS email_aliases_expires_at_index')
    this.schema.alterTable('email_aliases', (t) => {
      t.dropColumn('expires_at')
    })
  }
}
