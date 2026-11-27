import type { Readable } from 'node:stream'
import type { HealthCheckResult } from './common.js'

export interface PutObjectOptions {
  contentType?: string
  metadata?: Record<string, string>
}

export interface StoredObjectInfo {
  key: string
  size: number
  /** Hex-encoded SHA-256 of the object content. */
  sha256: string
  etag?: string
}

export interface ObjectHead {
  key: string
  size: number
  contentType?: string
  metadata: Record<string, string>
  lastModified?: Date
}

export interface StorageUsage {
  objectCount: number
  totalBytes: number
  /** True when computed from a full listing; false when estimated or partial. */
  exact: boolean
}

/** Object storage backend used for raw messages and attachments. */
export interface StorageProvider {
  readonly key: string
  /** Human-readable location (bucket name, directory path). */
  readonly location: string
  put(key: string, body: Buffer, options?: PutObjectOptions): Promise<StoredObjectInfo>
  get(key: string): Promise<Buffer>
  getStream(key: string): Promise<Readable>
  head(key: string): Promise<ObjectHead | null>
  delete(key: string): Promise<void>
  list(prefix: string, cursor?: string): Promise<{ keys: string[]; nextCursor?: string }>
  usage(prefix?: string): Promise<StorageUsage>
  healthCheck(): Promise<HealthCheckResult>
}
