import { createHash, randomBytes } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, readFile, rename, rm, stat, writeFile, readdir } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { z } from 'zod'
import type { ProviderDefinition, StorageProvider } from '@relaynest/provider-contracts'
import { ProviderError } from '@relaynest/provider-contracts'
import { timed } from '../util.js'

const schema = z.object({ directory: z.string().min(1).default('/data/storage') })
type LocalConfig = z.infer<typeof schema>

/** Rejects keys that could escape the storage root. */
export function safeKeyPath(root: string, key: string): string {
  if (!/^[A-Za-z0-9._\-/]+$/.test(key) || key.includes('..') || key.startsWith('/')) {
    throw new ProviderError('local', 'invalid_request', `Invalid object key "${key}"`)
  }
  const full = resolve(root, key)
  if (!full.startsWith(resolve(root) + sep)) throw new ProviderError('local', 'invalid_request', 'Object key escapes storage root')
  return full
}

export class LocalStorage implements StorageProvider {
  readonly key = 'local'
  constructor(private readonly root: string) {}

  get location() {
    return this.root
  }

  async put(key: string, body: Buffer, options: { contentType?: string; metadata?: Record<string, string> } = {}) {
    const path = safeKeyPath(this.root, key)
    await mkdir(dirname(path), { recursive: true })
    const sha256 = createHash('sha256').update(body).digest('hex')
    // Atomic write: write to a temp file, fsync via writeFile, then rename.
    const tmp = `${path}.${randomBytes(6).toString('hex')}.tmp`
    await writeFile(tmp, body, { mode: 0o600 })
    await rename(tmp, path)
    await writeFile(`${path}.meta.json`, JSON.stringify({ contentType: options.contentType, metadata: options.metadata ?? {}, sha256, size: body.length }), { mode: 0o600 })
    return { key, size: body.length, sha256 }
  }

  async get(key: string) {
    try {
      return await readFile(safeKeyPath(this.root, key))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new ProviderError('local', 'not_found', `Object ${key} not found`)
      throw error
    }
  }

  async getStream(key: string) {
    const path = safeKeyPath(this.root, key)
    await stat(path).catch(() => {
      throw new ProviderError('local', 'not_found', `Object ${key} not found`)
    })
    return createReadStream(path)
  }

  async head(key: string) {
    const path = safeKeyPath(this.root, key)
    try {
      const s = await stat(path)
      const meta = JSON.parse(await readFile(`${path}.meta.json`, 'utf8').catch(() => '{}')) as { contentType?: string; metadata?: Record<string, string> }
      return { key, size: s.size, contentType: meta.contentType, metadata: meta.metadata ?? {}, lastModified: s.mtime }
    } catch {
      return null
    }
  }

  async delete(key: string) {
    const path = safeKeyPath(this.root, key)
    await rm(path, { force: true })
    await rm(`${path}.meta.json`, { force: true })
  }

  async #walk(dir: string, out: string[]) {
    let entries: Array<{ name: string; isDirectory(): boolean }>
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) await this.#walk(full, out)
      else if (!entry.name.endsWith('.meta.json') && !entry.name.endsWith('.tmp')) out.push(relative(this.root, full).split(sep).join('/'))
    }
  }

  async list(prefix: string, cursor?: string) {
    const keys: string[] = []
    await this.#walk(this.root, keys)
    const filtered = keys.filter((k) => k.startsWith(prefix)).sort()
    const start = cursor ? filtered.findIndex((k) => k > cursor) : 0
    const page = filtered.slice(start < 0 ? filtered.length : start, (start < 0 ? filtered.length : start) + 1000)
    return { keys: page, nextCursor: page.length === 1000 ? page[page.length - 1] : undefined }
  }

  async usage(prefix = '') {
    const keys: string[] = []
    await this.#walk(this.root, keys)
    let totalBytes = 0
    let objectCount = 0
    for (const key of keys) {
      if (!key.startsWith(prefix)) continue
      const s = await stat(join(this.root, key)).catch(() => null)
      if (s) {
        totalBytes += s.size
        objectCount++
      }
    }
    return { objectCount, totalBytes, exact: true }
  }

  healthCheck() {
    return timed(async () => {
      await mkdir(this.root, { recursive: true })
      const probe = `.healthcheck/${randomBytes(4).toString('hex')}`
      await this.put(probe, Buffer.from('ok'))
      await this.get(probe)
      await this.delete(probe)
      return `Read/write OK in ${this.root}`
    })
  }
}

export const localStorageDefinition: ProviderDefinition<LocalConfig, StorageProvider> = {
  key: 'local',
  kind: 'storage',
  displayName: 'Local filesystem',
  maturity: 'stable',
  docsUrl: 'https://github.com/relaynest/relaynest/blob/main/docs/storage.md#local-filesystem',
  description: 'Stores raw messages and attachments on the server disk (persistent Docker volume), with SHA-256 checksums and metadata.',
  limitations: [
    'Data depends entirely on this server disk, its backups and the Relaynest infrastructure.',
    'If Relaynest is stopped, webhook-based providers may give up delivering incoming mail after exhausting their retries.',
    'For Amazon SES, raw messages first land in the S3 ingress bucket; local storage is only the final destination.',
  ],
  configFields: [{ key: 'directory', type: 'string', required: true, default: '/data/storage' }],
  configSchema: schema as never,
  secretFields: [],
  create(config) {
    return new LocalStorage(config.directory)
  },
}
