import env from '#start/env'
import { EnvelopeEncryptor, parseMasterKey, type MasterKey } from '@relaynest/core'

function loadKeys(): MasterKey[] {
  const primaryId = env.get('RELAYNEST_MASTER_KEY_ID') ?? 'primary'
  const keys = [parseMasterKey(primaryId, env.get('RELAYNEST_MASTER_KEY').release())]
  const previous = env.get('RELAYNEST_PREVIOUS_MASTER_KEYS')?.release()
  for (const entry of (previous ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)) {
    const idx = entry.indexOf(':')
    if (idx <= 0) throw new Error('RELAYNEST_PREVIOUS_MASTER_KEYS entries must be "id:key"')
    keys.push(parseMasterKey(entry.slice(0, idx), entry.slice(idx + 1)))
  }
  return keys
}

/** Envelope encryptor using the master key(s) from the environment (never stored in the DB). */
const encryptor = new EnvelopeEncryptor(loadKeys())
export default encryptor
