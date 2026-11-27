import { createHash } from 'node:crypto'
import type { Readable } from 'node:stream'
import { z } from 'zod'
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
  type ServerSideEncryption,
} from '@aws-sdk/client-s3'
import { ProviderError, type ProviderDefinition, type StorageProvider } from '@relaynest/provider-contracts'
import { awsError } from '../email/aws-ses/errors.js'
import { timed } from '../util.js'

const base = z.object({
  bucket: z.string().min(3).max(63),
  region: z.string().default('auto'),
  accessKeyId: z.string().min(4),
  secretAccessKey: z.string().min(8),
  prefix: z.string().default(''),
})

const s3Schema = base.extend({
  region: z.string().min(3),
  endpoint: z.string().url().optional().or(z.literal('').transform(() => undefined)),
  serverSideEncryption: z.enum(['none', 'AES256', 'aws:kms']).default('AES256'),
  kmsKeyId: z.string().optional(),
  forcePathStyle: z.boolean().default(false),
})
const r2Schema = base.extend({ accountId: z.string().regex(/^[a-f0-9]{32}$/), jurisdiction: z.enum(['default', 'eu', 'fedramp']).default('default') })
const compatSchema = base.extend({ endpoint: z.string().url(), forcePathStyle: z.boolean().default(true) })

interface S3StorageOptions {
  key: string
  client: S3Client
  bucket: string
  prefix: string
  sse?: { mode: ServerSideEncryption; kmsKeyId?: string }
}

export class S3Storage implements StorageProvider {
  constructor(private readonly o: S3StorageOptions) {}

  get key() {
    return this.o.key
  }

  get location() {
    return `s3://${this.o.bucket}/${this.o.prefix}`
  }

  #k(key: string) {
    return `${this.o.prefix}${key}`
  }

  async put(key: string, body: Buffer, options: { contentType?: string; metadata?: Record<string, string> } = {}) {
    const sha256 = createHash('sha256').update(body).digest('hex')
    try {
      const res = await this.o.client.send(
        new PutObjectCommand({
          Bucket: this.o.bucket,
          Key: this.#k(key),
          Body: body,
          ContentType: options.contentType,
          Metadata: { ...options.metadata, sha256 },
          ChecksumSHA256: createHash('sha256').update(body).digest('base64'),
          ServerSideEncryption: this.o.sse?.mode,
          SSEKMSKeyId: this.o.sse?.kmsKeyId,
        })
      )
      return { key, size: body.length, sha256, etag: res.ETag }
    } catch (error) {
      throw awsError(error, this.o.key)
    }
  }

  async get(key: string) {
    try {
      const res = await this.o.client.send(new GetObjectCommand({ Bucket: this.o.bucket, Key: this.#k(key) }))
      return Buffer.from(await res.Body!.transformToByteArray())
    } catch (error) {
      throw awsError(error, this.o.key)
    }
  }

  async getStream(key: string) {
    try {
      const res = await this.o.client.send(new GetObjectCommand({ Bucket: this.o.bucket, Key: this.#k(key) }))
      return res.Body as Readable
    } catch (error) {
      throw awsError(error, this.o.key)
    }
  }

  async head(key: string) {
    try {
      const res = await this.o.client.send(new HeadObjectCommand({ Bucket: this.o.bucket, Key: this.#k(key) }))
      return { key, size: res.ContentLength ?? 0, contentType: res.ContentType, metadata: res.Metadata ?? {}, lastModified: res.LastModified }
    } catch (error) {
      const e = awsError(error, this.o.key)
      if (e.code === 'not_found' || e.status === 404) return null
      throw e
    }
  }

  async delete(key: string) {
    try {
      await this.o.client.send(new DeleteObjectCommand({ Bucket: this.o.bucket, Key: this.#k(key) }))
    } catch (error) {
      throw awsError(error, this.o.key)
    }
  }

  async list(prefix: string, cursor?: string) {
    try {
      const res = await this.o.client.send(new ListObjectsV2Command({ Bucket: this.o.bucket, Prefix: this.#k(prefix), ContinuationToken: cursor }))
      return { keys: (res.Contents ?? []).map((c) => c.Key!.slice(this.o.prefix.length)), nextCursor: res.NextContinuationToken }
    } catch (error) {
      throw awsError(error, this.o.key)
    }
  }

  async usage(prefix = '') {
    let objectCount = 0
    let totalBytes = 0
    let token: string | undefined
    let pages = 0
    do {
      const res = await this.o.client.send(new ListObjectsV2Command({ Bucket: this.o.bucket, Prefix: this.#k(prefix), ContinuationToken: token }))
      for (const c of res.Contents ?? []) {
        objectCount++
        totalBytes += c.Size ?? 0
      }
      token = res.NextContinuationToken
      pages++
    } while (token && pages < 50)
    return { objectCount, totalBytes, exact: !token }
  }

  healthCheck() {
    return timed(async () => {
      const probe = `.healthcheck/${Date.now()}`
      await this.put(probe, Buffer.from('ok'), { contentType: 'text/plain' })
      const body = await this.get(probe)
      await this.delete(probe)
      if (body.toString() !== 'ok') throw new ProviderError(this.o.key, 'unknown', 'Read-back mismatch')
      return `Read/write OK on ${this.location}`
    })
  }
}

export const s3StorageDefinition: ProviderDefinition<z.infer<typeof s3Schema>, StorageProvider> = {
  key: 's3',
  kind: 'storage',
  displayName: 'Amazon S3',
  maturity: 'stable',
  docsUrl: 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/Welcome.html',
  description: 'Amazon S3 bucket with server-side encryption (SSE-S3 or SSE-KMS) and SHA-256 integrity checks.',
  limitations: ['Configure lifecycle rules in S3 for long-term archival classes; Relaynest applies its own retention policy.'],
  configFields: [
    { key: 'bucket', type: 'string', required: true },
    { key: 'region', type: 'string', required: true, placeholder: 'eu-west-3' },
    { key: 'accessKeyId', type: 'string', required: true },
    { key: 'secretAccessKey', type: 'secret', required: true },
    { key: 'prefix', type: 'string', required: false, placeholder: 'relaynest/' },
    { key: 'serverSideEncryption', type: 'select', required: false, default: 'AES256', options: [ { value: 'AES256', label: 'SSE-S3 (AES256)' }, { value: 'aws:kms', label: 'SSE-KMS' }, { value: 'none', label: 'None' } ] },
    { key: 'kmsKeyId', type: 'string', required: false, showWhen: { field: 'serverSideEncryption', equals: ['aws:kms'] } },
    { key: 'endpoint', type: 'url', required: false },
    { key: 'forcePathStyle', type: 'boolean', required: false, default: false },
  ],
  configSchema: s3Schema as never,
  secretFields: ['secretAccessKey'],
  create(config) {
    const client = new S3Client({ region: config.region, endpoint: config.endpoint, forcePathStyle: config.forcePathStyle, credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey } })
    return new S3Storage({
      key: 's3',
      client,
      bucket: config.bucket,
      prefix: config.prefix,
      sse: config.serverSideEncryption === 'none' ? undefined : { mode: config.serverSideEncryption as ServerSideEncryption, kmsKeyId: config.kmsKeyId },
    })
  },
}

export const r2StorageDefinition: ProviderDefinition<z.infer<typeof r2Schema>, StorageProvider> = {
  key: 'cloudflare-r2',
  kind: 'storage',
  displayName: 'Cloudflare R2',
  maturity: 'stable',
  docsUrl: 'https://developers.cloudflare.com/r2/api/s3/api/',
  description: 'Cloudflare R2 through its S3-compatible API (no egress fees).',
  limitations: ['Amazon SES cannot write directly to R2: SES receiving still needs an S3 ingress bucket.'],
  configFields: [
    { key: 'accountId', type: 'string', required: true },
    { key: 'bucket', type: 'string', required: true },
    { key: 'accessKeyId', type: 'string', required: true },
    { key: 'secretAccessKey', type: 'secret', required: true },
    { key: 'jurisdiction', type: 'select', required: false, default: 'default', options: [ { value: 'default', label: 'Default' }, { value: 'eu', label: 'EU' }, { value: 'fedramp', label: 'FedRAMP' } ] },
    { key: 'region', type: 'string', required: false, default: 'auto' },
    { key: 'prefix', type: 'string', required: false },
  ],
  configSchema: r2Schema as never,
  secretFields: ['secretAccessKey'],
  create(config) {
    const sub = config.jurisdiction === 'default' ? '' : `.${config.jurisdiction}`
    const client = new S3Client({
      region: config.region || 'auto',
      endpoint: `https://${config.accountId}${sub}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    })
    return new S3Storage({ key: 'cloudflare-r2', client, bucket: config.bucket, prefix: config.prefix })
  },
}

export const s3CompatibleStorageDefinition: ProviderDefinition<z.infer<typeof compatSchema>, StorageProvider> = {
  key: 's3-compatible',
  kind: 'storage',
  displayName: 'S3-compatible storage',
  maturity: 'stable',
  docsUrl: 'https://github.com/relaynest/relaynest/blob/main/docs/storage.md#s3-compatible',
  description: 'Any S3-compatible service: MinIO, Backblaze B2, Wasabi, DigitalOcean Spaces, Scaleway, OVHcloud and more.',
  limitations: ['Server-side encryption and checksum support vary by vendor.'],
  configFields: [
    { key: 'endpoint', type: 'url', required: true, placeholder: 'https://s3.eu-central-003.backblazeb2.com' },
    { key: 'region', type: 'string', required: true, default: 'us-east-1' },
    { key: 'bucket', type: 'string', required: true },
    { key: 'accessKeyId', type: 'string', required: true },
    { key: 'secretAccessKey', type: 'secret', required: true },
    { key: 'forcePathStyle', type: 'boolean', required: false, default: true },
    { key: 'prefix', type: 'string', required: false },
  ],
  configSchema: compatSchema as never,
  secretFields: ['secretAccessKey'],
  create(config) {
    const client = new S3Client({
      region: config.region,
      endpoint: config.endpoint,
      forcePathStyle: config.forcePathStyle,
      credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    })
    return new S3Storage({ key: 's3-compatible', client, bucket: config.bucket, prefix: config.prefix })
  },
}
