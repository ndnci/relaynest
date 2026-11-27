import type { LucidModel } from '@adonisjs/lucid/types/model'
import { ApiError } from '#services/api_error'

/** Loads a row by id restricted to the principal's workspace (prevents IDOR). */
export async function findInWorkspace<T extends LucidModel>(
  model: T,
  id: string,
  workspaceId: string,
  resource: string
): Promise<InstanceType<T>> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw ApiError.notFound(resource)
  const row = await model.query().where('id', id).where('workspace_id', workspaceId).first()
  if (!row) throw ApiError.notFound(resource)
  return row as InstanceType<T>
}
