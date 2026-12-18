import { test } from '@japa/runner'
import env from '#start/env'
import { webhookUrl } from '#services/webhook_urls'

test.group('Webhook URLs', (group) => {
  const original = env.get('PUBLIC_URL')
  group.each.teardown(() => env.set('PUBLIC_URL', original))

  test('keep the path of a public URL behind a reverse proxy', ({ assert }) => {
    const endpoint = { id: '0b6c2b9e-0000-4000-8000-000000000001', purpose: 'inbound' } as const
    env.set('PUBLIC_URL', 'https://mail.example.com/relaynest/')
    assert.equal(
      webhookUrl(endpoint),
      'https://mail.example.com/relaynest/api/webhooks/inbound/0b6c2b9e-0000-4000-8000-000000000001'
    )
    env.set('PUBLIC_URL', 'https://relaynest.example.com')
    assert.equal(
      webhookUrl(endpoint),
      'https://relaynest.example.com/api/webhooks/inbound/0b6c2b9e-0000-4000-8000-000000000001'
    )
  })
})
