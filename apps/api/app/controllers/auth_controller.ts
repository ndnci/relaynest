import env from '#start/env'
import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import string from '@adonisjs/core/helpers/string'
import { ROLE_SCOPES } from '@relaynest/shared'
import User from '#models/user'
import Workspace from '#models/workspace'
import WorkspaceMember from '#models/workspace_member'
import { loginValidator, passwordChangeValidator, signupValidator } from '#validators/common'
import { audit } from '#services/audit'
import { ApiError } from '#services/api_error'
import hash from '@adonisjs/core/services/hash'

export async function presentSession(user: User) {
  const memberships = await WorkspaceMember.query()
    .where('userId', user.id)
    .preload('workspace')
    .orderBy('createdAt', 'asc')
  return {
    user: { id: user.id, email: user.email, fullName: user.fullName, locale: user.locale },
    workspaces: memberships.map((m) => ({
      id: m.workspace.id,
      name: m.workspace.name,
      slug: m.workspace.slug,
      role: m.role,
      scopes: ROLE_SCOPES[m.role],
    })),
  }
}

export default class AuthController {
  /** Tells the web app whether the instance needs its first account. */
  async status({ response }: HttpContext) {
    const count = await User.query().count('* as total')
    const hasUsers = Number(count[0].$extras.total) > 0
    return response.ok({
      needsSetup: !hasUsers,
      signupOpen: !hasUsers || env.get('SIGNUP_MODE', 'closed') === 'open',
    })
  }

  /** Creates an account and its workspace. The first account becomes owner; later ones require SIGNUP_MODE=open. */
  async signup(ctx: HttpContext) {
    const { request, auth, response } = ctx
    const data = await request.validateUsing(signupValidator)
    const user = await db.transaction(async (trx) => {
      // Serialize first-user creation to avoid a race between two setup requests.
      await trx.rawQuery('LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE')
      const existing = await User.query({ client: trx }).count('* as total')
      const isFirst = Number(existing[0].$extras.total) === 0
      if (!isFirst && env.get('SIGNUP_MODE', 'closed') !== 'open')
        throw new ApiError('signup_closed', 403)
      if (
        await User.query({ client: trx })
          .whereRaw('lower(email) = ?', [data.email.toLowerCase()])
          .first()
      )
        throw new ApiError('email_taken', 409)
      const created = await User.create(
        {
          email: data.email.toLowerCase(),
          fullName: data.fullName ?? null,
          password: data.password,
          isActive: true,
          locale: 'en',
        },
        { client: trx }
      )
      const name = data.workspaceName ?? 'My workspace'
      const workspace = await Workspace.create(
        {
          name,
          slug: `${string.slug(name).toLowerCase().slice(0, 40) || 'workspace'}-${created.id.slice(0, 6)}`,
          settings: {},
        },
        { client: trx }
      )
      await WorkspaceMember.create(
        { workspaceId: workspace.id, userId: created.id, role: 'owner' },
        { client: trx }
      )
      return created
    })
    await auth.use('web').login(user)
    const session = await presentSession(user)
    await audit({
      workspaceId: session.workspaces[0]?.id ?? null,
      action: 'auth.signup',
      principal: {
        type: 'user',
        id: user.id,
        workspaceId: '',
        scopes: new Set(),
        identityIds: null,
        mailboxIds: null,
      },
      actorLabel: user.email,
      ip: request.ip(),
    })
    return response.created(session)
  }

  async login({ request, auth, response }: HttpContext) {
    const { email, password } = await request.validateUsing(loginValidator)
    const user = await User.verifyCredentials(email.toLowerCase(), password)
    if (!user.isActive) throw new ApiError('account_disabled', 403)
    await auth.use('web').login(user)
    user.lastLoginAt = DateTime.now()
    await user.save()
    const session = await presentSession(user)
    for (const w of session.workspaces)
      await audit({
        workspaceId: w.id,
        action: 'auth.login',
        actorLabel: user.email,
        ip: request.ip(),
        principal: {
          type: 'user',
          id: user.id,
          workspaceId: w.id,
          scopes: new Set(),
          identityIds: null,
          mailboxIds: null,
        },
      })
    return response.ok(session)
  }

  async logout({ auth, response }: HttpContext) {
    await auth.use('web').logout()
    return response.noContent()
  }

  async me({ auth, response }: HttpContext) {
    await auth.use('web').authenticate()
    return response.ok(await presentSession(auth.use('web').user!))
  }

  async changePassword({ auth, request, response }: HttpContext) {
    await auth.use('web').authenticate()
    const user = auth.use('web').user!
    const data = await request.validateUsing(passwordChangeValidator)
    if (!(await hash.use('argon').verify(user.password, data.currentPassword)))
      throw new ApiError('invalid_credentials', 400)
    user.password = data.newPassword
    await user.save()
    return response.noContent()
  }
}
