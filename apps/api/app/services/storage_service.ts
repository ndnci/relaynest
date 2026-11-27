import env from '#start/env'
import { createHash } from 'node:crypto'
import type { Readable } from 'node:stream'
import { DateTime } from 'luxon'
import { LocalStorage } from '@relaynest/providers'
import type { StorageProvider } from '@relaynest/provider-contracts'
import ProviderConnection from '#models/provider_connection'
import StorageObject, { type StorageObjectKind } from '#models/storage_object'
import Workspace from '#models/workspace'
import { instanceFor } from '#services/provider_factory'
import { ApiError } from '#services/api_error'

const builtinLocal = new LocalStorage(env.get('STORAGE_LOCAL_DIR'))

export interface ResolvedStorage {
  connection: ProviderConnection | null
  provider: StorageProvider
}

/**
 * Object storage facade. Every write records a StorageObject row with checksum
 * so that the database is the index of what is stored where.
 */
export class StorageService {
  async resolve(workspaceId: string): Promise<ResolvedStorage> {
    const workspace = await Workspace.findOrFail(workspaceId)
    const id = workspace.settings.defaultStorageConnectionId
    if (id) {
      const connection = await ProviderConnection.query()
        .where({ id, workspaceId, kind: 'storage' })
        .first()
      if (connection)
        return {
          connection,
          provider: await instanceFor(connection as ProviderConnection & { kind: 'storage' }),
        }
    }
    return { connection: null, provider: builtinLocal }
  }

  async providerFor(object: StorageObject): Promise<StorageProvider> {
    if (!object.providerConnectionId) return builtinLocal
    const connection = await ProviderConnection.findOrFail(object.providerConnectionId)
    return instanceFor(connection as ProviderConnection & { kind: 'storage' })
  }

  async put(input: {
    workspaceId: string
    key: string
    body: Buffer
    kind: StorageObjectKind
    contentType?: string
    target?: ResolvedStorage
  }): Promise<StorageObject> {
    const target = input.target ?? (await this.resolve(input.workspaceId))
    const info = await target.provider.put(input.key, input.body, {
      contentType: input.contentType,
      metadata: { workspace: input.workspaceId, kind: input.kind },
    })
    const expected = createHash('sha256').update(input.body).digest('hex')
    if (info.sha256 !== expected) throw new ApiError('storage_integrity_failed', 500)
    return StorageObject.create({
      workspaceId: input.workspaceId,
      providerConnectionId: target.connection?.id ?? null,
      backendKey: target.provider.key,
      objectKey: input.key,
      kind: input.kind,
      sizeBytes: info.size,
      sha256: info.sha256,
      contentType: input.contentType ?? null,
    })
  }

  async read(object: StorageObject): Promise<Buffer> {
    const provider = await this.providerFor(object)
    const body = await provider.get(object.objectKey)
    if (createHash('sha256').update(body).digest('hex') !== object.sha256)
      throw new ApiError('storage_integrity_failed', 500)
    return body
  }

  async stream(object: StorageObject): Promise<Readable> {
    return (await this.providerFor(object)).getStream(object.objectKey)
  }

  /** Deletes the stored bytes and marks the index row as deleted. */
  async remove(object: StorageObject): Promise<void> {
    const provider = await this.providerFor(object)
    await provider.delete(object.objectKey)
    object.deletedAt = DateTime.now()
    await object.save()
  }

  builtin() {
    return builtinLocal
  }
}

export default new StorageService()
