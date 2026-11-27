import type { HttpContext } from '@adonisjs/core/http'
import string from '@adonisjs/core/helpers/string'
import db from '@adonisjs/lucid/services/db'
import User from '#models/user'
import Workspace from '#models/workspace'
import WorkspaceMember from '#models/workspace_member'
import {
  memberRoleValidator,
  memberValidator,
  workspaceSettingsValidator,
  workspaceValidator,
} from '#validators/common'
import { auditFromContext } from '#services/audit'
import { ApiError } from '#services/api_error'
import { presentSession } from '#controllers/auth_controller'
import { generatePassword } from '@relaynest/core'

export default class WorkspacesController {
  async store({ auth, request, response }: HttpContext) {
    await auth.use('web').authenticate()
    const user = auth.use('web').user!
    const { name } = await request.validateUsing(workspaceValidator)
    await db.transaction(async (trx) => {
      const workspace = await Workspace.create(
        {
          name,
          slug: `${string.slug(name).toLowerCase().slice(0, 40) || 'workspace'}-${crypto.randomUUID().slice(0, 6)}`,
          settings: {},
        },
        { client: trx }
      )
      await WorkspaceMember.create(
        { workspaceId: workspace.id, userId: user.id, role: 'owner' },
        { client: trx }
      )
    })
    return response.created(await presentSession(user))
  }

  async show(ctx: HttpContext) {
    const workspace = await Workspace.findOrFail(ctx.principal!.workspaceId)
    return {
      id: workspace.id,
      name: workspace.name,
      slug: workspace.slug,
      settings: workspace.settings,
    }
  }

  async update(ctx: HttpContext) {
    ctx.permissions.requireAdmin('settings:manage')
    const data = await ctx.request.validateUsing(workspaceSettingsValidator)
    const workspace = await Workspace.findOrFail(ctx.principal!.workspaceId)
    if (data.name) workspace.name = data.name
    if (data.settings) workspace.settings = { ...workspace.settings, ...data.settings }
    await workspace.save()
    await auditFromContext(ctx, 'workspace.update', { type: 'workspace', id: workspace.id })
    return {
      id: workspace.id,
      name: workspace.name,
      slug: workspace.slug,
      settings: workspace.settings,
    }
  }

  async members(ctx: HttpContext) {
    ctx.permissions.require('members:manage')
    const members = await WorkspaceMember.query()
      .where('workspaceId', ctx.principal!.workspaceId)
      .preload('user')
      .orderBy('createdAt')
    return members.map((m) => ({
      id: m.id,
      role: m.role,
      userId: m.userId,
      email: m.user.email,
      fullName: m.user.fullName,
      isActive: m.user.isActive,
      lastLoginAt: m.user.lastLoginAt?.toISO() ?? null,
    }))
  }

  /** Adds a member. Unknown users are created with a generated temporary password returned once. */
  async addMember(ctx: HttpContext) {
    ctx.permissions.requireAdmin('members:manage')
    const data = await ctx.request.validateUsing(memberValidator)
    if (data.role === 'owner') throw new ApiError('owner_role_reserved', 422)
    let temporaryPassword: string | undefined
    let user = await User.query().whereRaw('lower(email) = ?', [data.email.toLowerCase()]).first()
    if (!user) {
      temporaryPassword = data.password ? undefined : generatePassword(20)
      user = await User.create({
        email: data.email.toLowerCase(),
        fullName: data.fullName ?? null,
        password: data.password ?? temporaryPassword!,
        isActive: true,
        locale: 'en',
      })
    }
    const existing = await WorkspaceMember.query()
      .where({ workspaceId: ctx.principal!.workspaceId, userId: user.id })
      .first()
    if (existing) throw new ApiError('member_exists', 409)
    const member = await WorkspaceMember.create({
      workspaceId: ctx.principal!.workspaceId,
      userId: user.id,
      role: data.role,
    })
    await auditFromContext(ctx, 'member.add', { type: 'user', id: user.id }, { role: data.role })
    return ctx.response.created({
      id: member.id,
      userId: user.id,
      email: user.email,
      role: member.role,
      temporaryPassword,
    })
  }

  async updateMember(ctx: HttpContext) {
    ctx.permissions.requireAdmin('members:manage')
    const { role } = await ctx.request.validateUsing(memberRoleValidator)
    const member = await WorkspaceMember.query()
      .where({ id: ctx.params.id, workspaceId: ctx.principal!.workspaceId })
      .firstOrFail()
    if (member.role === 'owner' || role === 'owner') throw new ApiError('owner_role_reserved', 422)
    member.role = role
    await member.save()
    await auditFromContext(ctx, 'member.role', { type: 'user', id: member.userId }, { role })
    return { id: member.id, role: member.role }
  }

  async removeMember(ctx: HttpContext) {
    ctx.permissions.requireAdmin('members:manage')
    const member = await WorkspaceMember.query()
      .where({ id: ctx.params.id, workspaceId: ctx.principal!.workspaceId })
      .firstOrFail()
    if (member.role === 'owner') throw new ApiError('owner_role_reserved', 422)
    await member.delete()
    await auditFromContext(ctx, 'member.remove', { type: 'user', id: member.userId })
    return ctx.response.noContent()
  }
}
