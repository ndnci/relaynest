import { BaseSeeder } from '@adonisjs/lucid/seeders'
import db from '@adonisjs/lucid/services/db'
import User from '#models/user'
import Workspace from '#models/workspace'
import WorkspaceMember from '#models/workspace_member'

/**
 * Local development account with its own empty workspace, so the UI can be explored without touching
 * real data. Runs only in development: `node ace db:seed --files database/seeders/development_seeder.ts`.
 * Credentials: dev@relaynest.localhost / relaynest-dev-password
 */
export default class DevelopmentSeeder extends BaseSeeder {
  static environment = ['development']

  async run() {
    const email = 'dev@relaynest.localhost'
    if (await User.findBy('email', email)) return
    await db.transaction(async (trx) => {
      const user = await User.create(
        {
          email,
          fullName: 'Development user',
          password: 'relaynest-dev-password',
          isActive: true,
          locale: 'en',
        },
        { client: trx }
      )
      const workspace = await Workspace.create(
        { name: 'Development', slug: `development-${user.id.slice(0, 6)}`, settings: {} },
        { client: trx }
      )
      await WorkspaceMember.create(
        { workspaceId: workspace.id, userId: user.id, role: 'owner' },
        { client: trx }
      )
    })
  }
}
