import { test } from '@japa/runner'
import { createToken, createWorkspace, resetDatabase } from '#tests/helpers'

test.group('Domains', (group) => {
  group.each.setup(() => resetDatabase())

  test('validates domain syntax', async ({ client }) => {
    const { workspace } = await createWorkspace()
    const token = await createToken(workspace.id)
    const res = await client
      .post('/api/v1/domains/diagnose')
      .bearerToken(token)
      .json({ name: 'not a domain' })
    res.assertStatus(422)
    res.assertBodyContains({ errors: [{ code: 'domain_invalid' }] })
  })

  test('creates a domain with DMARC recommendation and enforces catch-all destination', async ({
    client,
    assert,
  }) => {
    const { workspace } = await createWorkspace()
    const token = await createToken(workspace.id)
    const res = await client
      .post('/api/v1/domains')
      .bearerToken(token)
      .json({ name: 'r7k4.relaynest-unit.test', receivingEnabled: false })
    res.assertStatus(201)
    assert.isTrue(res.body().records.some((r: { purpose: string }) => r.purpose === 'dmarc'))
    const catchAll = await client
      .patch(`/api/v1/domains/${res.body().id}`)
      .bearerToken(token)
      .json({ catchAllEnabled: true })
    catchAll.assertStatus(422)
    const dup = await client
      .post('/api/v1/domains')
      .bearerToken(token)
      .json({ name: 'r7k4.relaynest-unit.test', receivingEnabled: false })
    dup.assertStatus(409)
  })
})
