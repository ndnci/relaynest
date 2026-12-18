import { BaseCommand, flags } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'

/**
 * Creates the first account and accepts an API token without the web interface
 * (`node ace relaynest:bootstrap`). Every flag falls back to an environment variable, so that a
 * container can run it at start. Secrets are read from files and never printed.
 */
export default class Bootstrap extends BaseCommand {
  static commandName = 'relaynest:bootstrap'
  static description = 'Create the first account and its API token without the web interface'
  static options: CommandOptions = { startApp: true }

  @flags.string({ description: 'Email of the first account (RELAYNEST_BOOTSTRAP_EMAIL)' })
  declare email?: string

  @flags.string({
    description:
      'File holding its password; a generated one is written there when absent (RELAYNEST_BOOTSTRAP_PASSWORD_FILE)',
  })
  declare passwordFile?: string

  @flags.string({
    description:
      'File holding an API token to accept; a generated one is written there when absent or empty (RELAYNEST_BOOTSTRAP_TOKEN_FILE)',
  })
  declare tokenFile?: string

  @flags.string({
    description: 'Name of its workspace (RELAYNEST_BOOTSTRAP_WORKSPACE, default "Default")',
  })
  declare workspace?: string

  async run() {
    const { bootstrap, BootstrapError } = await import('#services/bootstrap_service')
    const env = (key: string) => process.env[key]?.trim() || undefined
    const email = this.email ?? env('RELAYNEST_BOOTSTRAP_EMAIL')
    const passwordFile = this.passwordFile ?? env('RELAYNEST_BOOTSTRAP_PASSWORD_FILE')
    if (!email || !passwordFile) {
      this.logger.error('--email and --password-file (or their environment variables) are required')
      this.exitCode = 1
      return
    }
    try {
      const done = await bootstrap({
        email,
        passwordFile,
        tokenFile: this.tokenFile ?? env('RELAYNEST_BOOTSTRAP_TOKEN_FILE') ?? null,
        workspace: this.workspace ?? env('RELAYNEST_BOOTSTRAP_WORKSPACE') ?? null,
      })
      if (done.userCreated) this.logger.success(`Created the first account ${email.toLowerCase()}`)
      else
        this.logger.info(`The account ${email.toLowerCase()} exists already; its password is kept`)
      if (done.passwordGenerated) this.logger.info(`Wrote a generated password to ${passwordFile}`)
      if (done.tokenStored) this.logger.success('Stored the API token of the token file')
      if (done.tokenGenerated) this.logger.info('Wrote a generated API token to the token file')
    } catch (error) {
      if (!(error instanceof BootstrapError)) throw error
      this.logger.error(error.message)
      this.exitCode = 1
    }
  }
}
