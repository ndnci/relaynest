import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    this.schema.createTable('ai_provider_connections', (t) => {
      t.uuid('id').primary().defaultTo(this.raw('gen_random_uuid()'))
      t.uuid('workspace_id')
        .notNullable()
        .references('id')
        .inTable('workspaces')
        .onDelete('CASCADE')
      t.string('provider_key', 40).notNullable()
      t.string('name', 120).notNullable()
      t.string('base_url', 500).nullable()
      // Encrypted envelope holding the API key; never serialized.
      t.jsonb('secrets').nullable()
      t.string('default_model', 200).nullable()
      t.boolean('is_active').notNullable().defaultTo(false)
      t.string('status', 16).notNullable().defaultTo('unknown')
      t.text('status_message').nullable()
      t.timestamp('last_checked_at', { useTz: true }).nullable()
      t.timestamp('created_at', { useTz: true }).notNullable()
      t.timestamp('updated_at', { useTz: true }).notNullable()
      t.index(['workspace_id'])
    })
    // At most one active assistant provider per workspace.
    this.schema.raw(
      'CREATE UNIQUE INDEX ai_provider_connections_active_unique ON ai_provider_connections (workspace_id) WHERE is_active'
    )

    this.schema.createTable('ai_conversations', (t) => {
      t.uuid('id').primary().defaultTo(this.raw('gen_random_uuid()'))
      t.uuid('workspace_id')
        .notNullable()
        .references('id')
        .inTable('workspaces')
        .onDelete('CASCADE')
      t.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE')
      t.string('title', 200).notNullable()
      t.uuid('provider_connection_id')
        .nullable()
        .references('id')
        .inTable('ai_provider_connections')
        .onDelete('SET NULL')
      t.string('model', 200).nullable()
      // Tool calls waiting for the user's approval before the conversation can continue.
      t.jsonb('pending').nullable()
      t.timestamp('created_at', { useTz: true }).notNullable()
      t.timestamp('updated_at', { useTz: true }).notNullable()
      t.index(['workspace_id', 'user_id', 'updated_at'])
    })

    this.schema.createTable('ai_messages', (t) => {
      t.uuid('id').primary().defaultTo(this.raw('gen_random_uuid()'))
      t.uuid('conversation_id')
        .notNullable()
        .references('id')
        .inTable('ai_conversations')
        .onDelete('CASCADE')
      // Insertion order; several messages can share a timestamp within one turn.
      t.specificType('seq', 'bigserial').notNullable()
      t.string('role', 16).notNullable()
      t.text('content').notNullable().defaultTo('')
      t.jsonb('tool_calls').nullable()
      t.string('tool_call_id', 120).nullable()
      t.string('tool_name', 64).nullable()
      t.boolean('is_error').notNullable().defaultTo(false)
      t.jsonb('usage').nullable()
      t.timestamp('created_at', { useTz: true }).notNullable()
      t.index(['conversation_id', 'seq'])
      t.check("role in ('user','assistant','tool')")
    })
  }

  async down() {
    this.schema.dropTable('ai_messages')
    this.schema.dropTable('ai_conversations')
    this.schema.dropTable('ai_provider_connections')
  }
}
