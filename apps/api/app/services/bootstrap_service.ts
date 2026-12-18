import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import db from '@adonisjs/lucid/services/db'
import string from '@adonisjs/core/helpers/string'
import {
  generateApiToken,
  generatePassword,
  parseApiToken,
  safeEqual,
  sha256Hex,
} from '@relaynest/core'
import { SCOPES } from '@relaynest/shared'
import ApiToken from '#models/api_token'
import User from '#models/user'
import Workspace from '#models/workspace'
import WorkspaceMember from '#models/workspace_member'

export interface BootstrapInput {
  email: string
  /** Holds the account's password; written with a generated one when absent. */
  passwordFile: string
  /** Holds an API token (`rn_…`) to accept; written with a generated one when absent or empty. */
  tokenFile?: string | null
  workspace?: string | null
}

export interface BootstrapResult {
  userCreated: boolean
  passwordGenerated: boolean
  tokenStored: boolean
  tokenGenerated: boolean
  workspaceId: string
}

/** A refusal: nothing was changed. The message never holds a secret. */
export class BootstrapError extends Error {}

const MIN_PASSWORD = 12

async function readSecret(file: string) {
  if (!existsSync(file)) return null
  const value = (await readFile(file, 'utf8')).trim()
  return value.length ? value : null
}

/** Writes a new secret file, readable by its owner only, and never over an existing one. */
async function writeSecret(file: string, value: string) {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 })
  await writeFile(file, `${value}\n`, { mode: 0o600, flag: 'wx' })
}

/**
 * Creates the first account without the web interface, and accepts an API token for it, so that
 * another program can drive this instance through the API alone. Running it again changes
 * nothing: an existing password is never rewritten, an existing token never duplicated.
 */
export async function bootstrap(input: BootstrapInput): Promise<BootstrapResult> {
  const email = input.email.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
    throw new BootstrapError('the bootstrap email address is not valid')

  let password = await readSecret(input.passwordFile)
  if (password !== null && password.length < MIN_PASSWORD)
    throw new BootstrapError(`the password file must hold at least ${MIN_PASSWORD} characters`)

  let tokenValue = input.tokenFile ? await readSecret(input.tokenFile) : null
  if (tokenValue !== null && parseApiToken(tokenValue)?.prefix !== 'rn')
    throw new BootstrapError('the token file does not hold a Relaynest API token (rn_…)')

  const passwordGenerated = password === null
  const tokenGenerated = Boolean(input.tokenFile) && tokenValue === null
  const generatedToken = tokenGenerated ? generateApiToken('rn') : null
  if (generatedToken) tokenValue = generatedToken.token

  const result = await db.transaction(async (trx) => {
    // The same lock as the sign-up form: two first accounts can never be created at once.
    await trx.rawQuery('LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE')
    let user = await User.query({ client: trx }).whereRaw('lower(email) = ?', [email]).first()
    let workspaceId: string
    let userCreated = false
    if (!user) {
      const existing = await User.query({ client: trx }).count('* as total')
      if (Number(existing[0].$extras.total) > 0)
        throw new BootstrapError(
          `this instance already has accounts and none is ${email}: nothing was changed`
        )
      if (password === null) password = generatePassword(32)
      user = await User.create(
        { email, fullName: null, password, isActive: true, locale: 'en' },
        { client: trx }
      )
      const name = input.workspace?.trim() || 'Default'
      const workspace = await Workspace.create(
        {
          name,
          slug: `${string.slug(name).toLowerCase().slice(0, 40) || 'workspace'}-${user.id.slice(0, 6)}`,
          settings: {},
        },
        { client: trx }
      )
      await WorkspaceMember.create(
        { workspaceId: workspace.id, userId: user.id, role: 'owner' },
        { client: trx }
      )
      workspaceId = workspace.id
      userCreated = true
    } else {
      const membership = await WorkspaceMember.query({ client: trx })
        .where('userId', user.id)
        .where('role', 'owner')
        .orderBy('createdAt', 'asc')
        .first()
      if (!membership) throw new BootstrapError(`${email} owns no workspace: nothing was changed`)
      workspaceId = membership.workspaceId
    }

    let tokenStored = false
    if (tokenValue !== null) {
      const parsed = parseApiToken(tokenValue)!
      const hash = sha256Hex(tokenValue)
      const known = await ApiToken.query({ client: trx }).where('publicId', parsed.publicId).first()
      if (known && (!safeEqual(known.tokenHash, hash) || known.workspaceId !== workspaceId))
        throw new BootstrapError('another token already uses the identifier of the token file')
      if (!known) {
        await ApiToken.create(
          {
            workspaceId,
            createdByUserId: user.id,
            name: 'Bootstrap',
            kind: 'api',
            publicId: parsed.publicId,
            tokenHash: hash,
            scopes: [...SCOPES],
            identityIds: null,
            mailboxIds: null,
            expiresAt: null,
          },
          { client: trx }
        )
        tokenStored = true
      }
    }
    return { userCreated, tokenStored, workspaceId }
  })

  // Written once the account and the token exist: a failure above leaves no file behind.
  const wrotePassword = result.userCreated && passwordGenerated
  if (wrotePassword) await writeSecret(input.passwordFile, password!)
  if (generatedToken && input.tokenFile) await writeSecret(input.tokenFile, generatedToken.token)
  return {
    userCreated: result.userCreated,
    passwordGenerated: wrotePassword,
    tokenStored: result.tokenStored,
    tokenGenerated: Boolean(generatedToken),
    workspaceId: result.workspaceId,
  }
}
