import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    this.schema.raw('CREATE EXTENSION IF NOT EXISTS pgcrypto')

    this.schema.createTable('users', (t) => {
      t.uuid('id').primary().defaultTo(this.raw('gen_random_uuid()'))
      t.string('email', 254).notNullable()
      t.string('full_name', 120).nullable()
      t.string('password').notNullable()
      t.boolean('is_active').notNullable().defaultTo(true)
      t.string('locale', 10).notNullable().defaultTo('en')
      t.timestamp('last_login_at', { useTz: true }).nullable()
      t.timestamp('created_at', { useTz: true }).notNullable()
      t.timestamp('updated_at', { useTz: true }).notNullable()
    })
    this.schema.raw('CREATE UNIQUE INDEX users_email_lower_unique ON users (lower(email))')

    this.schema.createTable('workspaces', (t) => {
      t.uuid('id').primary().defaultTo(this.raw('gen_random_uuid()'))
      t.string('name', 120).notNullable()
      t.string('slug', 64).notNullable().unique()
      t.jsonb('settings').notNullable().defaultTo('{}')
      t.timestamp('created_at', { useTz: true }).notNullable()
      t.timestamp('updated_at', { useTz: true }).notNullable()
    })

    this.schema.createTable('workspace_members', (t) => {
      t.uuid('id').primary().defaultTo(this.raw('gen_random_uuid()'))
      t.uuid('workspace_id')
        .notNullable()
        .references('id')
        .inTable('workspaces')
        .onDelete('CASCADE')
      t.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE')
      t.enu('role', ['owner', 'admin', 'operator', 'viewer'], {
        useNative: true,
        enumName: 'workspace_role',
      }).notNullable()
      t.timestamp('created_at', { useTz: true }).notNullable()
      t.timestamp('updated_at', { useTz: true }).notNullable()
      t.unique(['workspace_id', 'user_id'])
      t.index(['user_id'])
    })
  }

  async down() {
    this.schema.dropTable('workspace_members')
    this.schema.raw('DROP TYPE IF EXISTS workspace_role')
    this.schema.dropTable('workspaces')
    this.schema.dropTable('users')
  }
}
