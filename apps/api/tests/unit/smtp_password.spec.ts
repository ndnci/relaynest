import { test } from '@japa/runner'
import hash from '@adonisjs/core/services/hash'
import encryptor from '#services/crypto'

test.group('Secrets at rest', () => {
  test('uses Argon2id for password hashing', async ({ assert }) => {
    const value = await hash.use('argon').make('secret-password')
    assert.match(value, /^\$argon2id\$/)
  })

  test('master key encryption round-trips with context binding', ({ assert }) => {
    const envelope = encryptor.encryptJson({ apiKey: 'x' }, 'ctx:1')
    assert.deepEqual(encryptor.decryptJson(envelope, 'ctx:1'), { apiKey: 'x' })
    assert.throws(() => encryptor.decryptJson(envelope, 'ctx:2'))
  })
})
