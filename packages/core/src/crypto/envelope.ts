import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

/**
 * Envelope encryption with AES-256-GCM.
 *
 * Every secret gets its own random data-encryption key (DEK). The DEK is
 * encrypted ("wrapped") with the master key-encryption key (KEK) provided via
 * environment variables, never stored in the database. Multiple KEKs can be
 * configured to support rotation: the first one encrypts, all of them decrypt.
 */
export interface MasterKey {
  id: string
  key: Buffer
}

export interface EncryptedEnvelope {
  v: 1
  kid: string
  /** Wrapped DEK: iv(12) | tag(16) | ciphertext(32), base64. */
  dek: string
  iv: string
  tag: string
  ct: string
}

const ALGO = 'aes-256-gcm'

function gcmEncrypt(key: Buffer, plaintext: Buffer, aad: Buffer) {
  const iv = randomBytes(12)
  const cipher = createCipheriv(ALGO, key, iv)
  cipher.setAAD(aad)
  const ct = Buffer.concat([cipher.update(plaintext), cipher.final()])
  return { iv, tag: cipher.getAuthTag(), ct }
}

function gcmDecrypt(key: Buffer, iv: Buffer, tag: Buffer, ct: Buffer, aad: Buffer) {
  const decipher = createDecipheriv(ALGO, key, iv)
  decipher.setAAD(aad)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(ct), decipher.final()])
}

/** Parses `RELAYNEST_MASTER_KEY`-style values: base64 or hex encoded 32-byte keys. */
export function parseMasterKey(id: string, encoded: string): MasterKey {
  const trimmed = encoded.trim()
  let key: Buffer
  if (/^[0-9a-f]{64}$/i.test(trimmed)) key = Buffer.from(trimmed, 'hex')
  else key = Buffer.from(trimmed.replace(/^base64:/, ''), 'base64')
  if (key.length !== 32) {
    throw new Error(`Master key "${id}" must decode to exactly 32 bytes (got ${key.length})`)
  }
  return { id, key }
}

export class EnvelopeEncryptor {
  readonly #keys: MasterKey[]

  constructor(keys: MasterKey[]) {
    if (keys.length === 0) throw new Error('At least one master key is required')
    this.#keys = keys
  }

  encrypt(plaintext: string | Buffer, context = ''): EncryptedEnvelope {
    const kek = this.#keys[0]!
    const aad = Buffer.from(context, 'utf8')
    const dek = randomBytes(32)
    const wrapped = gcmEncrypt(kek.key, dek, Buffer.from(`dek:${kek.id}`))
    const data = gcmEncrypt(dek, Buffer.isBuffer(plaintext) ? plaintext : Buffer.from(plaintext, 'utf8'), aad)
    dek.fill(0)
    return {
      v: 1,
      kid: kek.id,
      dek: Buffer.concat([wrapped.iv, wrapped.tag, wrapped.ct]).toString('base64'),
      iv: data.iv.toString('base64'),
      tag: data.tag.toString('base64'),
      ct: data.ct.toString('base64'),
    }
  }

  decrypt(envelope: EncryptedEnvelope, context = ''): Buffer {
    const kek = this.#keys.find((k) => k.id === envelope.kid)
    if (!kek) throw new Error(`Unknown master key id "${envelope.kid}"`)
    const wrapped = Buffer.from(envelope.dek, 'base64')
    const dek = gcmDecrypt(
      kek.key,
      wrapped.subarray(0, 12),
      wrapped.subarray(12, 28),
      wrapped.subarray(28),
      Buffer.from(`dek:${kek.id}`)
    )
    try {
      return gcmDecrypt(
        dek,
        Buffer.from(envelope.iv, 'base64'),
        Buffer.from(envelope.tag, 'base64'),
        Buffer.from(envelope.ct, 'base64'),
        Buffer.from(context, 'utf8')
      )
    } finally {
      dek.fill(0)
    }
  }

  decryptString(envelope: EncryptedEnvelope, context = ''): string {
    return this.decrypt(envelope, context).toString('utf8')
  }

  encryptJson(value: unknown, context = ''): EncryptedEnvelope {
    return this.encrypt(JSON.stringify(value), context)
  }

  decryptJson<T>(envelope: EncryptedEnvelope, context = ''): T {
    return JSON.parse(this.decryptString(envelope, context)) as T
  }

  /** True when the envelope was produced with a key other than the current primary key. */
  needsRotation(envelope: EncryptedEnvelope): boolean {
    return envelope.kid !== this.#keys[0]!.id
  }
}

export function isEncryptedEnvelope(value: unknown): value is EncryptedEnvelope {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as EncryptedEnvelope).v === 1 &&
    typeof (value as EncryptedEnvelope).ct === 'string'
  )
}
