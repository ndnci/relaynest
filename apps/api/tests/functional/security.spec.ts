import { test } from '@japa/runner'
import { signRelaynestPayload } from '@relaynest/core'
import Message from '#models/message'
import IncomingEvent from '#models/incoming_event'
import inbound from '#services/inbound_service'
import { ensureEndpoint, endpointSecret } from '#services/webhook_endpoints_service'
import { WebhookVerificationError } from '@relaynest/provider-contracts'
import type { ApiError } from '#services/api_error'
import {
  createMailSetup,
  createToken,
  createWorkspace,
  rawMessage,
  resetDatabase,
} from '#tests/helpers'

async function deliverInbound(
  setup: Awaited<ReturnType<typeof createMailSetup>>,
  to: string,
  subject: string,
  html?: string
) {
  const endpoint = await ensureEndpoint(setup.receiver, 'inbound')
  const raw = rawMessage({ to, subject, html, attachment: true })
  const result = await inbound.handleWebhook(endpoint, {
    headers: {
      'x-relaynest-signature': signRelaynestPayload(endpointSecret(endpoint), raw),
      'x-relaynest-recipients': to,
    },
    rawBody: raw,
    body: null,
    url: '/',
  })
  await inbound.process(result[0]!.eventId)
  return Message.query().where('subject', subject).firstOrFail()
}

test.group('Security: authentication and authorization', (group) => {
  group.each.setup(() => resetDatabase())

  test('rejects unauthenticated and invalid credentials', async ({ client }) => {
    ;(await client.get('/api/v1/domains')).assertStatus(401)
    ;(
      await client.get('/api/v1/domains').header('authorization', 'Bearer rn_invalid')
    ).assertStatus(401)
    ;(
      await client
        .get('/api/v1/domains')
        .header('authorization', 'Bearer rn_AAAAAAAAAA_' + 'x'.repeat(40))
    ).assertStatus(401)
  })

  test('revoked and expired tokens are refused', async ({ client }) => {
    const { workspace } = await createWorkspace()
    const revoked = await createToken(workspace.id, { revoked: true })
    const expired = await createToken(workspace.id, { expired: true })
    const valid = await createToken(workspace.id)
    ;(await client.get('/api/v1/token/self').bearerToken(revoked)).assertStatus(401)
    ;(await client.get('/api/v1/token/self').bearerToken(expired)).assertStatus(401)
    ;(await client.get('/api/v1/token/self').bearerToken(valid)).assertStatus(200)
  })

  test('identity-restricted tokens cannot read other mailboxes or send as other identities', async ({
    client,
    assert,
  }) => {
    const setup = await createMailSetup()
    const jobsMessage = await deliverInbound(setup, 'jobs@example.test', 'For jobs')
    const supportMessage = await deliverInbound(setup, 'support@example.test', 'For support')
    const token = await createToken(setup.workspace.id, {
      scopes: [
        'messages:read',
        'messages:send',
        'attachments:read',
        'identities:read',
        'domains:write',
      ],
      identityIds: [setup.jobs.id],
      mailboxIds: [setup.jobsBox.id],
    })

    ;(await client.get(`/api/v1/messages/${jobsMessage.id}`).bearerToken(token)).assertStatus(200)
    ;(await client.get(`/api/v1/messages/${supportMessage.id}`).bearerToken(token)).assertStatus(
      403
    )
    const list = await client.get('/api/v1/messages').bearerToken(token)
    assert.deepEqual(
      list.body().data.map((m: { id: string }) => m.id),
      [jobsMessage.id]
    )
    const identities = await client.get('/api/v1/identities').bearerToken(token)
    assert.deepEqual(
      identities.body().map((i: { address: string }) => i.address),
      ['jobs@example.test']
    )

    const spoof = await client
      .post('/api/v1/messages/send')
      .bearerToken(token)
      .json({ from: 'support@example.test', to: ['x@example.org'], subject: 's', text: 't' })
    spoof.assertStatus(403)
    // Restricted principals can never administer infrastructure, even with the scope.
    ;(
      await client
        .post('/api/v1/domains')
        .bearerToken(token)
        .json({ name: 'other.test', receivingEnabled: false })
    ).assertStatus(403)
  })

  test('attachment downloads require authorization on the message', async ({ client }) => {
    const setup = await createMailSetup()
    const supportMessage = await deliverInbound(setup, 'support@example.test', 'Private')
    await supportMessage.load('attachments')
    const token = await createToken(setup.workspace.id, {
      scopes: ['messages:read', 'attachments:read'],
      identityIds: [setup.jobs.id],
      mailboxIds: [setup.jobsBox.id],
    })
    ;(
      await client
        .get(`/api/v1/attachments/${supportMessage.attachments[0]!.id}/download`)
        .bearerToken(token)
    ).assertStatus(403)
    const admin = await createToken(setup.workspace.id)
    const ok = await client
      .get(`/api/v1/attachments/${supportMessage.attachments[0]!.id}/download`)
      .bearerToken(admin)
    ok.assertStatus(200)
    ok.assertHeader('x-content-type-options', 'nosniff')
  })

  test('workspaces are isolated', async ({ client }) => {
    const setup = await createMailSetup()
    const message = await deliverInbound(setup, 'jobs@example.test', 'Isolated')
    const other = await createWorkspace('Other')
    const token = await createToken(other.workspace.id)
    ;(await client.get(`/api/v1/messages/${message.id}`).bearerToken(token)).assertStatus(404)
    ;(await client.get(`/api/v1/domains/${setup.domain.id}`).bearerToken(token)).assertStatus(404)
  })

  test('tokens cannot grant scopes their creator lacks', async ({ client }) => {
    const { workspace } = await createWorkspace()
    const limited = await createToken(workspace.id, { scopes: ['tokens:manage', 'messages:read'] })
    const res = await client
      .post('/api/v1/tokens')
      .bearerToken(limited)
      .json({ name: 'x', kind: 'api', scopes: ['providers:manage'] })
    res.assertStatus(403)
    res.assertBodyContains({ errors: [{ code: 'token_scope_escalation' }] })
  })

  test('provider secrets are never returned', async ({ client, assert }) => {
    const { workspace } = await createWorkspace()
    const token = await createToken(workspace.id)
    const created = await client
      .post('/api/v1/providers')
      .bearerToken(token)
      .json({
        kind: 'email',
        providerKey: 'resend',
        name: 'Resend',
        config: { apiKey: 're_supersecretvalue123', region: 'eu-west-1' },
      })
    created.assertStatus(201)
    assert.notInclude(JSON.stringify(created.body()), 're_supersecretvalue123')
    assert.isTrue(created.body().secrets.apiKey)
    const list = await client.get('/api/v1/providers').bearerToken(token)
    assert.notInclude(JSON.stringify(list.body()), 're_supersecretvalue123')
  })

  test('SSRF: provider endpoints on private networks are refused', async ({ client }) => {
    const { workspace } = await createWorkspace()
    const token = await createToken(workspace.id)
    const res = await client
      .post('/api/v1/providers')
      .bearerToken(token)
      .json({
        kind: 'mailbox',
        providerKey: 'stalwart',
        name: 'meta',
        config: {
          baseUrl: 'http://169.254.169.254/latest',
          apiKey: 'API_secretsecret',
          imapHost: 'imap.example.com',
        },
      })
    res.assertStatus(422)
    res.assertBodyContains({ errors: [{ code: 'provider_target_blocked' }] })
  })

  test('internal SMTP endpoints require the internal token', async ({ client }) => {
    ;(
      await client.post('/api/internal/smtp/authenticate').json({ username: 'a', password: 'b' })
    ).assertStatus(401)
    ;(
      await client
        .post('/api/internal/smtp/authenticate')
        .header('x-relaynest-internal-token', 'wrong')
        .json({ username: 'a', password: 'b' })
    ).assertStatus(401)
  })
})

test.group('Security: webhooks and content', (group) => {
  group.each.setup(() => resetDatabase())

  test('webhook signature failures are rejected and nothing is stored', async ({ assert }) => {
    const setup = await createMailSetup()
    const endpoint = await ensureEndpoint(setup.receiver, 'inbound')
    const raw = rawMessage({ to: 'jobs@example.test', subject: 'x' })
    const request = {
      headers: {
        'x-relaynest-signature': signRelaynestPayload('wrong-secret', raw),
        'x-relaynest-recipients': 'jobs@example.test',
      },
      rawBody: raw,
      body: null,
      url: '/',
    }
    await assert.rejects(() => inbound.handleWebhook(endpoint, request), WebhookVerificationError)
    await assert.rejects(
      () =>
        inbound.handleWebhook(endpoint, {
          ...request,
          headers: { 'x-relaynest-recipients': 'jobs@example.test' },
        }),
      WebhookVerificationError
    )
    assert.equal((await IncomingEvent.all()).length, 0)
  })

  test('unknown recipients are rejected unless catch-all is enabled', async ({ assert }) => {
    const setup = await createMailSetup()
    const endpoint = await ensureEndpoint(setup.receiver, 'inbound')
    const raw = rawMessage({ to: 'nobody@example.test', subject: 'x' })
    const request = {
      headers: {
        'x-relaynest-signature': signRelaynestPayload(endpointSecret(endpoint), raw),
        'x-relaynest-recipients': 'nobody@example.test',
      },
      rawBody: raw,
      body: null,
      url: '/',
    }
    await assert.rejects(async () => {
      try {
        await inbound.handleWebhook(endpoint, request)
      } catch (error) {
        assert.equal((error as ApiError).code, 'recipient_rejected')
        throw error
      }
    })
    setup.domain.merge({ catchAllEnabled: true, catchAllMailboxId: setup.supportBox.id })
    await setup.domain.save()
    const [result] = await inbound.handleWebhook(endpoint, request)
    await inbound.process(result!.eventId)
    const message = await Message.query().where('subject', 'x').firstOrFail()
    assert.equal(message.mailboxId, setup.supportBox.id)
  })

  test('malicious HTML is sanitized and remote resources blocked', async ({ client, assert }) => {
    const setup = await createMailSetup()
    const message = await deliverInbound(
      setup,
      'jobs@example.test',
      'Malicious',
      '<p onclick="steal()">Hi</p><script>alert(1)</script><img src="https://tracker.example/p.gif"><a href="javascript:alert(1)">x</a><iframe src="https://evil.example"></iframe>'
    )
    const token = await createToken(setup.workspace.id)
    const res = await client.get(`/api/v1/messages/${message.id}`).bearerToken(token)
    const html: string = res.body().html
    assert.notMatch(html, /script|onclick|javascript:|iframe|tracker\.example/i)
    assert.isAbove(res.body().blockedRemoteResources, 0)
  })
})
