import { test } from '@japa/runner'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import hash from '@adonisjs/core/services/hash'
import { generateApiToken } from '@relaynest/core'
import { SCOPES } from '@relaynest/shared'
import ApiToken from '#models/api_token'
import User from '#models/user'
import WorkspaceMember from '#models/workspace_member'
import { bootstrap, BootstrapError } from '#services/bootstrap_service'
import { createWorkspace, resetDatabase } from '#tests/helpers'

test.group('Bootstrap without the web interface', (group) => {
  let dir: string
  group.each.setup(async () => {
    await resetDatabase()
    dir = await mkdtemp(join(tmpdir(), 'relaynest-bootstrap-'))
    return () => rm(dir, { recursive: true, force: true })
  })

  test('creates the first account with the given password and accepts the given token', async ({
    client,
    assert,
  }) => {
    const passwordFile = join(dir, 'password')
    const tokenFile = join(dir, 'token')
    const token = generateApiToken('rn').token
    await writeFile(passwordFile, 'a-long-enough-password\n')
    await writeFile(tokenFile, `${token}\n`)

    const done = await bootstrap({
      email: 'Owner@Example.com',
      passwordFile,
      tokenFile,
      workspace: 'Mail',
    })
    assert.deepEqual(
      { ...done, workspaceId: undefined },
      {
        userCreated: true,
        passwordGenerated: false,
        tokenStored: true,
        tokenGenerated: false,
        workspaceId: undefined,
      }
    )
    const user = await User.findByOrFail('email', 'owner@example.com')
    assert.isTrue(await hash.use('argon').verify(user.password, 'a-long-enough-password'))
    const member = await WorkspaceMember.query()
      .where('userId', user.id)
      .preload('workspace')
      .firstOrFail()
    assert.equal(member.role, 'owner')
    assert.equal(member.workspace.name, 'Mail')
    const stored = await ApiToken.query().where('workspaceId', member.workspaceId).firstOrFail()
    assert.deepEqual([...stored.scopes].sort(), [...SCOPES].sort())
    assert.notInclude(JSON.stringify(stored.$attributes), token)

    // The token drives the API.
    const self = await client.get('/api/v1/token/self').bearerToken(token)
    self.assertStatus(200)
    assert.equal(self.body().workspaceId, member.workspaceId)
    // Sign-up stays closed: the instance has its first account.
    ;(await client.get('/api/v1/auth/status')).assertBodyContains({ needsSetup: false })
  })

  test('generates the missing password and token into files only their owner reads', async ({
    client,
    assert,
  }) => {
    const passwordFile = join(dir, 'secrets', 'password')
    const tokenFile = join(dir, 'secrets', 'token')
    const done = await bootstrap({ email: 'owner@example.com', passwordFile, tokenFile })
    assert.isTrue(done.passwordGenerated)
    assert.isTrue(done.tokenGenerated)
    for (const file of [passwordFile, tokenFile])
      assert.equal((await stat(file)).mode & 0o777, 0o600)
    const password = (await readFile(passwordFile, 'utf8')).trim()
    assert.isAtLeast(password.length, 32)
    const user = await User.findByOrFail('email', 'owner@example.com')
    assert.isTrue(await hash.use('argon').verify(user.password, password))
    const token = (await readFile(tokenFile, 'utf8')).trim()
    ;(await client.get('/api/v1/token/self').bearerToken(token)).assertStatus(200)
    const member = await WorkspaceMember.query()
      .where('userId', user.id)
      .preload('workspace')
      .firstOrFail()
    assert.equal(member.workspace.name, 'Default')
  })

  test('running it again changes nothing', async ({ assert }) => {
    const passwordFile = join(dir, 'password')
    const tokenFile = join(dir, 'token')
    await bootstrap({ email: 'owner@example.com', passwordFile, tokenFile })
    const before = await User.findByOrFail('email', 'owner@example.com')
    const tokenBefore = await readFile(tokenFile, 'utf8')
    // Even with another password in the file, the existing one is kept.
    await writeFile(passwordFile, 'another-long-password')

    const again = await bootstrap({ email: 'owner@example.com', passwordFile, tokenFile })
    assert.deepInclude(again, {
      userCreated: false,
      passwordGenerated: false,
      tokenStored: false,
      tokenGenerated: false,
    })
    const after = await User.findByOrFail('email', 'owner@example.com')
    assert.equal(after.password, before.password)
    assert.equal(await readFile(tokenFile, 'utf8'), tokenBefore)
    assert.equal(Number((await User.query().count('* as total'))[0].$extras.total), 1)
    assert.equal(Number((await ApiToken.query().count('* as total'))[0].$extras.total), 1)
  })

  test('refuses, changing nothing, when other accounts exist or a file is wrong', async ({
    assert,
  }) => {
    const passwordFile = join(dir, 'password')
    const tokenFile = join(dir, 'token')
    await writeFile(tokenFile, 'not-a-token')
    await assert.rejects(
      () => bootstrap({ email: 'owner@example.com', passwordFile, tokenFile }),
      BootstrapError
    )
    await writeFile(tokenFile, '')
    await writeFile(passwordFile, 'short')
    await assert.rejects(
      () => bootstrap({ email: 'owner@example.com', passwordFile, tokenFile }),
      BootstrapError
    )
    assert.equal(Number((await User.query().count('* as total'))[0].$extras.total), 0)

    await createWorkspace()
    await writeFile(passwordFile, 'a-long-enough-password')
    await assert.rejects(
      () => bootstrap({ email: 'owner@example.com', passwordFile, tokenFile }),
      /already has accounts/
    )
    assert.isNull(await User.findBy('email', 'owner@example.com'))
    assert.equal(Number((await ApiToken.query().count('* as total'))[0].$extras.total), 0)
    assert.equal(await readFile(tokenFile, 'utf8'), '')
  })
})
