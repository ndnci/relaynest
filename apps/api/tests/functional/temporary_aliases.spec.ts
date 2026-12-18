import { test } from '@japa/runner'
import { DateTime } from 'luxon'
import { signRelaynestPayload } from '@relaynest/core'
import AuditLog from '#models/audit_log'
import EmailAlias from '#models/email_alias'
import Message from '#models/message'
import identities from '#services/identities_service'
import inbound from '#services/inbound_service'
import type { ApiError } from '#services/api_error'
import { ensureEndpoint, endpointSecret } from '#services/webhook_endpoints_service'
import { createMailSetup, createToken, rawMessage, resetDatabase } from '#tests/helpers'

function deliveryTo(secret: string, to: string, subject: string) {
  const raw = rawMessage({ to, subject })
  return {
    headers: {
      'x-relaynest-signature': signRelaynestPayload(secret, raw),
      'x-relaynest-recipients': to,
    },
    rawBody: raw,
    body: null,
    url: '/',
  }
}

test.group('Temporary aliases', (group) => {
  group.each.setup(() => resetDatabase())

  test('an alias created with an expiry returns it, and a past or invalid date is refused', async ({
    client,
    assert,
  }) => {
    const setup = await createMailSetup()
    const token = await createToken(setup.workspace.id)
    const expiresAt = DateTime.now().plus({ days: 7 }).toUTC().startOf('second')

    const created = await client.post('/api/v1/aliases').bearerToken(token).json({
      address: 'shop@example.test',
      mailboxId: setup.jobsBox.id,
      expiresAt: expiresAt.toISO(),
    })
    created.assertStatus(201)
    assert.equal(DateTime.fromISO(created.body().expiresAt).toMillis(), expiresAt.toMillis())
    assert.isNull(
      (
        await client
          .post('/api/v1/aliases')
          .bearerToken(token)
          .json({ address: 'kept@example.test', mailboxId: setup.jobsBox.id })
      ).body().expiresAt
    )

    for (const bad of [DateTime.now().minus({ minutes: 1 }).toISO(), 'next tuesday']) {
      const refused = await client
        .post('/api/v1/aliases')
        .bearerToken(token)
        .json({ address: 'late@example.test', mailboxId: setup.jobsBox.id, expiresAt: bad })
      refused.assertStatus(422)
      assert.equal(refused.body().errors[0].code, 'alias_expiry_invalid')
    }
    assert.isNull(await EmailAlias.findBy('address', 'late@example.test'))

    const listed = await client.get('/api/v1/aliases').bearerToken(token)
    assert.equal(
      listed.body().find((a: { address: string }) => a.address === 'shop@example.test').expiresAt,
      created.body().expiresAt
    )

    // The expiry can be moved or removed.
    const kept = await client
      .patch(`/api/v1/aliases/${created.body().id}`)
      .bearerToken(token)
      .json({ expiresAt: null })
    kept.assertStatus(200)
    assert.isNull(kept.body().expiresAt)
  })

  test('an expired alias receives nothing, even with a catch-all', async ({ assert }) => {
    const setup = await createMailSetup()
    setup.domain.merge({ catchAllEnabled: true, catchAllMailboxId: setup.supportBox.id })
    await setup.domain.save()
    const endpoint = await ensureEndpoint(setup.receiver, 'inbound')
    const secret = endpointSecret(endpoint)
    const alias = await identities.createAlias(setup.workspace.id, {
      address: 'shop@example.test',
      mailboxId: setup.jobsBox.id,
      expiresAt: DateTime.now().plus({ hours: 1 }).toISO(),
    })

    const [before] = await inbound.handleWebhook(
      endpoint,
      deliveryTo(secret, 'shop@example.test', 'In time')
    )
    await inbound.process(before!.eventId)
    assert.equal(
      (await Message.query().where('subject', 'In time').firstOrFail()).mailboxId,
      setup.jobsBox.id
    )

    // It expires: from that instant on, nothing is accepted for it.
    await EmailAlias.query()
      .where('id', alias.id)
      .update({ expiresAt: DateTime.now().minus({ seconds: 1 }).toSQL() })
    await assert.rejects(async () => {
      try {
        await inbound.handleWebhook(endpoint, deliveryTo(secret, 'shop@example.test', 'Too late'))
      } catch (error) {
        assert.equal((error as ApiError).code, 'recipient_rejected')
        throw error
      }
    })
    assert.isNull(await Message.query().where('subject', 'Too late').first())
  })

  test('the sweep removes expired aliases and records it', async ({ assert }) => {
    const setup = await createMailSetup()
    const expired = await identities.createAlias(setup.workspace.id, {
      address: 'old@example.test',
      mailboxId: setup.jobsBox.id,
      expiresAt: DateTime.now().plus({ minutes: 5 }).toISO(),
    })
    const current = await identities.createAlias(setup.workspace.id, {
      address: 'current@example.test',
      mailboxId: setup.jobsBox.id,
      expiresAt: DateTime.now().plus({ days: 1 }).toISO(),
    })
    const permanent = await identities.createAlias(setup.workspace.id, {
      address: 'permanent@example.test',
      mailboxId: setup.jobsBox.id,
    })
    await EmailAlias.query()
      .where('id', expired.id)
      .update({ expiresAt: DateTime.now().minus({ minutes: 1 }).toSQL() })

    assert.equal(await identities.expireAliases(), 1)
    assert.isNull(await EmailAlias.find(expired.id))
    assert.isNotNull(await EmailAlias.find(current.id))
    assert.isNotNull(await EmailAlias.find(permanent.id))
    const entry = await AuditLog.query().where('action', 'alias.expire').firstOrFail()
    assert.equal(entry.targetId, expired.id)
    assert.equal(entry.workspaceId, setup.workspace.id)
    assert.equal(await identities.expireAliases(), 0)
  })

  test('an expired alias can no longer be used as a sender', async ({ client, assert }) => {
    const setup = await createMailSetup()
    const token = await createToken(setup.workspace.id)
    const alias = await identities.createAlias(setup.workspace.id, {
      address: 'shop@example.test',
      identityId: setup.jobs.id,
      expiresAt: DateTime.now().plus({ hours: 1 }).toISO(),
    })
    await EmailAlias.query()
      .where('id', alias.id)
      .update({ expiresAt: DateTime.now().minus({ seconds: 1 }).toSQL() })
    const refused = await client
      .post('/api/v1/messages/send')
      .bearerToken(token)
      .json({
        from: 'shop@example.test',
        to: ['someone@example.org'],
        subject: 'Hello',
        text: 'Hi',
      })
    refused.assertStatus(422)
    assert.equal(refused.body().errors[0].code, 'sender_unknown')
  })
})
