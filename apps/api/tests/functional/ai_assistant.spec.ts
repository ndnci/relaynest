import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { test } from '@japa/runner'
import AiMessage from '#models/ai_message'
import ApiToken from '#models/api_token'
import AuditLog from '#models/audit_log'
import Mailbox from '#models/mailbox'
import WorkspaceMember from '#models/workspace_member'
import assistant, { type AssistantEvent } from '#services/ai/assistant_service'
import connections from '#services/ai/connections_service'
import { principalForMember } from '#services/principal_service'
import { createToken, createWorkspace, resetDatabase } from '#tests/helpers'

/**
 * A fake OpenAI-compatible provider: serves a model list and replays scripted chat completions as
 * server-sent events. Each scripted turn is either text or tool calls.
 */
type Turn = { text: string } | { tools: Array<{ name: string; args: Record<string, unknown> }> }
const script: Turn[] = []
const requests: Array<{
  messages: Array<{ role: string }>
  tools?: Array<{ function: { name: string } }>
}> = []
let server: Server
let baseUrl: string

function sse(res: import('node:http').ServerResponse, turn: Turn) {
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  const send = (payload: unknown) => res.write(`data: ${JSON.stringify(payload)}\n\n`)
  if ('text' in turn) {
    for (const part of turn.text.match(/.{1,8}/g) ?? [])
      send({ choices: [{ delta: { content: part } }] })
  } else {
    turn.tools.forEach((call, index) => {
      send({
        choices: [
          {
            delta: {
              tool_calls: [
                {
                  index,
                  id: `call_${index}_${call.name}`,
                  function: { name: call.name, arguments: '' },
                },
              ],
            },
          },
        ],
      })
      send({
        choices: [
          {
            delta: { tool_calls: [{ index, function: { arguments: JSON.stringify(call.args) } }] },
          },
        ],
      })
    })
  }
  send({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 5 } })
  res.end('data: [DONE]\n\n')
}

async function startFakeProvider() {
  server = createServer((req, res) => {
    if (req.headers.authorization !== 'Bearer sk-test-secret-123') {
      res.writeHead(401, { 'content-type': 'application/json' })
      return res.end(JSON.stringify({ error: { message: 'Invalid API key' } }))
    }
    if (req.method === 'GET' && req.url === '/v1/models') {
      res.writeHead(200, { 'content-type': 'application/json' })
      return res.end(
        JSON.stringify({ data: [{ id: 'test-chat' }, { id: 'text-embedding-small' }] })
      )
    }
    let body = ''
    req.on('data', (chunk) => (body += chunk))
    req.on('end', () => {
      requests.push(JSON.parse(body))
      sse(res, script.shift() ?? { text: 'No more scripted turns.' })
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`
}

async function setup(role: 'owner' | 'viewer' = 'owner') {
  const { user, workspace } = await createWorkspace()
  const member = await WorkspaceMember.query().where('userId', user.id).firstOrFail()
  if (role !== 'owner') {
    member.role = role
    await member.save()
  }
  const connection = await connections.create(workspace.id, {
    providerKey: 'openai-compatible',
    name: 'Fake',
    apiKey: 'sk-test-secret-123',
    baseUrl,
    defaultModel: 'test-chat',
  })
  return { user, workspace, member, connection, principal: principalForMember(user, member) }
}

async function runTurn(
  ctx: Awaited<ReturnType<typeof setup>>,
  input: Parameters<typeof assistant.run>[0]['input']
) {
  const events: AssistantEvent[] = []
  await assistant.run({
    principal: ctx.principal,
    user: ctx.user,
    role: ctx.member.role,
    input,
    emit: (e) => events.push(e),
    signal: new AbortController().signal,
  })
  return events
}

test.group('AI assistant: provider configuration', (group) => {
  group.setup(async () => {
    await startFakeProvider()
    return () => new Promise<void>((resolve) => server.close(() => resolve()))
  })
  group.each.setup(() => resetDatabase())

  test('guides setup through status states and never returns the API key', async ({
    client,
    assert,
  }) => {
    const { workspace } = await createWorkspace()
    const token = await createToken(workspace.id)
    const status = await client.get('/api/v1/ai/status').bearerToken(token)
    status.assertStatus(200)
    assert.equal(status.body().state, 'no_provider')
    assert.isTrue(status.body().canManage)

    const created = await client.post('/api/v1/ai/providers').bearerToken(token).json({
      providerKey: 'openai-compatible',
      name: 'Fake',
      apiKey: 'sk-test-secret-123',
      baseUrl,
    })
    created.assertStatus(201)
    assert.notInclude(JSON.stringify(created.body()), 'sk-test-secret-123')
    assert.isTrue(created.body().hasApiKey)
    assert.isTrue(created.body().isActive)
    assert.equal(created.body().status, 'healthy')
    assert.equal(
      (await client.get('/api/v1/ai/status').bearerToken(token)).body().state,
      'no_model'
    )

    const models = await client
      .get(`/api/v1/ai/providers/${created.body().id}/models`)
      .bearerToken(token)
    assert.deepEqual(models.body(), [{ id: 'test-chat', label: 'test-chat' }])

    await client
      .patch(`/api/v1/ai/providers/${created.body().id}`)
      .bearerToken(token)
      .json({ defaultModel: 'test-chat' })
    assert.equal((await client.get('/api/v1/ai/status').bearerToken(token)).body().state, 'ready')
    const list = await client.get('/api/v1/ai/providers').bearerToken(token)
    assert.notInclude(JSON.stringify(list.body()), 'sk-test-secret-123')
  })

  test('lists models for a draft configuration and reports a rejected key', async ({
    client,
    assert,
  }) => {
    const { workspace } = await createWorkspace()
    const token = await createToken(workspace.id)
    const ok = await client
      .post('/api/v1/ai/providers/models')
      .bearerToken(token)
      .json({ providerKey: 'openai-compatible', apiKey: 'sk-test-secret-123', baseUrl })
    ok.assertStatus(200)
    assert.lengthOf(ok.body(), 1)
    const bad = await client
      .post('/api/v1/ai/providers/models')
      .bearerToken(token)
      .json({ providerKey: 'openai-compatible', apiKey: 'wrong', baseUrl })
    bad.assertStatus(400)
    bad.assertBodyContains({ errors: [{ code: 'ai_provider_auth_failed' }] })
  })

  test('only settings managers configure providers; tokens cannot chat', async ({ client }) => {
    const { workspace } = await createWorkspace()
    const reader = await createToken(workspace.id, { scopes: ['domains:read'] })
    ;(
      await client
        .post('/api/v1/ai/providers')
        .bearerToken(reader)
        .json({ providerKey: 'openai', name: 'x', apiKey: 'k' })
    ).assertStatus(403)
    const admin = await createToken(workspace.id)
    const chat = await client.post('/api/v1/ai/chat').bearerToken(admin).json({ message: 'hi' })
    chat.assertStatus(403)
    chat.assertBodyContains({ errors: [{ code: 'ai_user_required' }] })
  })
})

test.group('AI assistant: chat and tools', (group) => {
  group.setup(async () => {
    await startFakeProvider()
    return () => new Promise<void>((resolve) => server.close(() => resolve()))
  })
  group.each.setup(async () => {
    await resetDatabase()
    script.length = 0
    requests.length = 0
  })

  test('runs read-only tools through the API and answers', async ({ assert }) => {
    const ctx = await setup()
    script.push(
      { tools: [{ name: 'list_domains', args: {} }] },
      { text: 'You have no domains yet.' }
    )
    const events = await runTurn(ctx, { message: 'Which domains do I have?' })

    assert.equal(events.find((e) => e.type === 'tool_result')?.type, 'tool_result')
    assert.isTrue(events.some((e) => e.type === 'tool_result' && e.ok))
    assert.equal(
      events
        .filter((e) => e.type === 'text')
        .map((e) => (e as { delta: string }).delta)
        .join(''),
      'You have no domains yet.'
    )
    assert.equal(events.at(-1)?.type, 'done')
    // The model saw only the tools the user may use, and the tool result on the second call.
    assert.isTrue(requests[0]!.tools!.some((t) => t.function.name === 'create_mailbox'))
    assert.deepEqual(
      requests[1]!.messages.map((m) => m.role),
      ['system', 'user', 'assistant', 'tool']
    )

    const conversationId = (events[0] as { id: string }).id
    const roles = (
      await AiMessage.query().where('conversationId', conversationId).orderBy('seq', 'asc')
    ).map((m) => m.role)
    assert.deepEqual(roles, ['user', 'assistant', 'tool', 'assistant'])
    assert.lengthOf(await ApiToken.query().where('kind', 'ai'), 0, 'the turn token is deleted')
    assert.lengthOf(await AuditLog.query().where('action', 'ai.tool_call'), 1)
  })

  test('waits for approval before changing anything', async ({ assert }) => {
    const ctx = await setup()
    script.push({ tools: [{ name: 'create_mailbox', args: { name: 'support' } }] })
    const first = await runTurn(ctx, { message: 'Create a support mailbox' })
    const approval = first.find((e) => e.type === 'approval_required') as Extract<
      AssistantEvent,
      { type: 'approval_required' }
    >
    assert.exists(approval)
    assert.lengthOf(await Mailbox.query().where('workspaceId', ctx.workspace.id), 0)

    script.push({ text: 'Done, the mailbox exists.' })
    const conversationId = (first[0] as { id: string }).id
    await runTurn(ctx, {
      conversationId,
      approvals: [{ toolCallId: approval.toolCalls[0]!.id, approved: true }],
    })
    assert.lengthOf(
      await Mailbox.query().where('workspaceId', ctx.workspace.id).where('name', 'support'),
      1
    )
  })

  test('a declined action is not executed and the model is told', async ({ assert }) => {
    const ctx = await setup()
    script.push({ tools: [{ name: 'create_mailbox', args: { name: 'sales' } }] })
    const first = await runTurn(ctx, { message: 'Create a sales mailbox' })
    const conversationId = (first[0] as { id: string }).id
    script.push({ text: 'Understood, nothing was created.' })
    await runTurn(ctx, {
      conversationId,
      approvals: [{ toolCallId: 'call_0_create_mailbox', approved: false }],
    })
    assert.lengthOf(await Mailbox.query().where('workspaceId', ctx.workspace.id), 0)
    const tool = await AiMessage.query()
      .where('conversationId', conversationId)
      .where('role', 'tool')
      .firstOrFail()
    assert.isTrue(tool.isError)
  })

  test('viewers never get write tools', async ({ assert }) => {
    const ctx = await setup('viewer')
    script.push({ text: 'Hello.' })
    await runTurn(ctx, { message: 'hi' })
    const names = requests[0]!.tools!.map((t) => t.function.name)
    assert.include(names, 'list_domains')
    assert.notInclude(names, 'create_mailbox')
    assert.notInclude(names, 'send_email')
  })
})
