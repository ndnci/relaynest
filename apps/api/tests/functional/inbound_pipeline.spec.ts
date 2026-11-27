import { test } from '@japa/runner'
import { signRelaynestPayload } from '@relaynest/core'
import IncomingEvent from '#models/incoming_event'
import Message from '#models/message'
import StorageObject from '#models/storage_object'
import inbound from '#services/inbound_service'
import storage from '#services/storage_service'
import { ensureEndpoint, endpointSecret } from '#services/webhook_endpoints_service'
import { createMailSetup, rawMessage, resetDatabase } from '#tests/helpers'

test.group('Inbound pipeline', (group) => {
  group.each.setup(() => resetDatabase())

  test('persists before acknowledging, deduplicates, stores raw + attachments and routes aliases', async ({
    assert,
  }) => {
    const setup = await createMailSetup()
    const endpoint = await ensureEndpoint(setup.receiver, 'inbound')
    const raw = rawMessage({ to: 'jobs@example.test', subject: 'CV', attachment: true })
    const request = {
      headers: {
        'x-relaynest-signature': signRelaynestPayload(endpointSecret(endpoint), raw),
        'x-relaynest-recipients': 'jobs@example.test',
      },
      rawBody: raw,
      body: null,
      url: '/',
    }
    const [first] = await inbound.handleWebhook(endpoint, request)
    const [second] = await inbound.handleWebhook(endpoint, request)
    assert.isFalse(first!.duplicate)
    assert.isTrue(second!.duplicate)
    const event = await IncomingEvent.findOrFail(first!.eventId)
    assert.equal(event.status, 'pending')
    assert.isNotNull(event.payloadObjectId)

    await inbound.process(event.id)
    await inbound.process(event.id) // idempotent
    const messages = await Message.query().where('subject', 'CV').preload('attachments')
    assert.lengthOf(messages, 1)
    const message = messages[0]!
    assert.equal(message.mailboxId, setup.jobsBox.id)
    assert.equal(message.attachments[0]!.filename, 'cv.pdf')
    const rawObject = await StorageObject.findOrFail(message.rawObjectId!)
    assert.equal(rawObject.kind, 'raw_message')
    assert.equal((await storage.read(rawObject)).toString(), raw.toString())
    await event.refresh()
    assert.equal(event.status, 'processed')
  })

  test('events stay pending without Redis and are re-enqueued by the sweeper', async ({
    assert,
  }) => {
    const setup = await createMailSetup()
    const endpoint = await ensureEndpoint(setup.receiver, 'inbound')
    const raw = rawMessage({ to: 'support@example.test', subject: 'Later' })
    const [result] = await inbound.handleWebhook(endpoint, {
      headers: {
        'x-relaynest-signature': signRelaynestPayload(endpointSecret(endpoint), raw),
        'x-relaynest-recipients': 'support@example.test',
      },
      rawBody: raw,
      body: null,
      url: '/',
    })
    await IncomingEvent.query()
      .where('id', result!.eventId)
      .update({ createdAt: new Date(Date.now() - 5 * 60_000) })
    assert.isAtLeast(await inbound.sweep(), 1)
  })

  test('malformed MIME does not lose the message', async ({ assert }) => {
    const setup = await createMailSetup()
    const endpoint = await ensureEndpoint(setup.receiver, 'inbound')
    const raw = Buffer.from(
      'Subject: broken\r\nContent-Type: multipart/mixed; boundary="zz"\r\n\r\n--zz\r\nContent-Type: text/plain\r\n\r\nhalf a message'
    )
    const [result] = await inbound.handleWebhook(endpoint, {
      headers: {
        'x-relaynest-signature': signRelaynestPayload(endpointSecret(endpoint), raw),
        'x-relaynest-recipients': 'jobs@example.test',
      },
      rawBody: raw,
      body: null,
      url: '/',
    })
    await inbound.process(result!.eventId)
    const message = await Message.query().where('subject', 'broken').firstOrFail()
    assert.include(message.textBody ?? '', 'half a message')
    assert.isNotNull(message.rawObjectId)
  })
})
