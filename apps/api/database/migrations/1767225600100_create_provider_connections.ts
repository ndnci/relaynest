import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    this.schema.createTable('provider_connections', (t) => {
      t.uuid('id').primary().defaultTo(this.raw('gen_random_uuid()'))
      t.uuid('workspace_id')
        .notNullable()
        .references('id')
        .inTable('workspaces')
        .onDelete('CASCADE')
      t.string('kind', 16).notNullable()
      t.string('provider_key', 40).notNullable()
      t.string('name', 120).notNullable()
      // Non-secret configuration only; secrets live in the encrypted envelope.
      t.jsonb('config').notNullable().defaultTo('{}')
      t.jsonb('secrets').nullable()
      t.string('status', 16).notNullable().defaultTo('unknown')
      t.text('health_message').nullable()
      t.integer('health_latency_ms').nullable()
      t.timestamp('last_checked_at', { useTz: true }).nullable()
      t.jsonb('capabilities').notNullable().defaultTo('{}')
      t.jsonb('resources').notNullable().defaultTo('{}')
      t.boolean('is_default').notNullable().defaultTo(false)
      t.timestamp('created_at', { useTz: true }).notNullable()
      t.timestamp('updated_at', { useTz: true }).notNullable()
      t.index(['workspace_id', 'kind'])
      t.check("kind in ('email','storage','dns','mailbox')")
    })
    // At most one default connection per kind and workspace.
    this.schema.raw(
      'CREATE UNIQUE INDEX provider_connections_default_unique ON provider_connections (workspace_id, kind) WHERE is_default'
    )
  }

  async down() {
    this.schema.dropTable('provider_connections')
  }
}
