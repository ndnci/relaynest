/**
 * End-to-end workflow against a running Relaynest stack (docker compose or dev).
 * Required env: E2E_BASE_URL (web), E2E_SMTP_HOST/PORT (gateway), E2E_MCP_URL,
 * E2E_SMTP_PROVIDER_HOST/PORT (SMTP sink such as Mailpit as seen by the API),
 * E2E_MAILPIT_API (Mailpit HTTP API as seen by the test runner).
 * Skipped when E2E_BASE_URL is not set.
 */
import { createHmac, randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import nodemailer from 'nodemailer'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { Browser, waitFor } from './client.js'

const BASE = process.env.E2E_BASE_URL
const run = BASE ? describe : describe.skip
const env = {
  smtpHost: process.env.E2E_SMTP_HOST ?? '127.0.0.1',
  smtpPort: Number(process.env.E2E_SMTP_PORT ?? 587),
  mcpUrl: process.env.E2E_MCP_URL ?? 'http://127.0.0.1:3100/mcp',
  sinkHost: process.env.E2E_SMTP_PROVIDER_HOST ?? 'mailpit',
  sinkPort: Number(process.env.E2E_SMTP_PROVIDER_PORT ?? 1025),
  mailpit: process.env.E2E_MAILPIT_API ?? 'http://127.0.0.1:8025',
  email: process.env.E2E_ADMIN_EMAIL ?? 'e2e-admin@example.com',
  password: process.env.E2E_ADMIN_PASSWORD ?? 'e2e-password-123456',
}

run('Relaynest end-to-end workflow', () => {
  const browser = new Browser(BASE!)
  const tag = randomBytes(3).toString('hex')
  const domainName = `e2e-${tag}.relaynest-e2e.test`
  const state: Record<string, any> = {}

  it('1. creates a workspace (first account) or signs in', async () => {
    const status = await browser.request('GET', '/api/v1/auth/status')
    if (status.body.needsSetup) {
      const res = await browser.request('POST', '/api/v1/auth/signup', { email: env.email, password: env.password, workspaceName: 'E2E' })
      expect(res.status).toBe(201)
    } else {
      const res = await browser.request('POST', '/api/v1/auth/login', { email: env.email, password: env.password })
      expect(res.status, JSON.stringify(res.body)).toBe(200)
    }
    const me = await browser.request('GET', '/api/v1/auth/me')
    expect(me.body.workspaces.length).toBeGreaterThan(0)
    state.workspaceId = me.body.workspaces[0].id
  })

  it('2. connects email providers (SMTP sending + webhook receiving)', async () => {
    const smtp = await browser.request('POST', '/api/v1/providers', { kind: 'email', providerKey: 'generic-smtp', name: `Sink ${tag}`, config: { host: env.sinkHost, port: env.sinkPort, security: 'none' } })
    expect(smtp.status, JSON.stringify(smtp.body)).toBe(201)
    expect(smtp.body.capabilities.canReceive).toBe(false)
    state.smtpProviderId = smtp.body.id
    const test = await browser.request('POST', `/api/v1/providers/${smtp.body.id}/test`)
    expect(test.body.ok, JSON.stringify(test.body)).toBe(true)
    const hook = await browser.request('POST', '/api/v1/providers', { kind: 'email', providerKey: 'generic-webhook', name: `Inbound ${tag}`, config: {} })
    expect(hook.status).toBe(201)
    state.webhookProviderId = hook.body.id
  })

  it('3-5. diagnoses a domain with existing MX and suggests random subdomains', async () => {
    const res = await browser.request('POST', '/api/v1/domains/diagnose', { name: 'gmail.com' })
    expect(res.status).toBe(200)
    expect(res.body.diagnostics.hasExistingMailService).toBe(true)
    expect(res.body.diagnostics.findings.find((f: any) => f.code === 'existing_mx').severity).toBe('critical')
    expect(res.body.suggestions.length).toBeGreaterThan(0)
    for (const s of res.body.suggestions) expect(s.label).toMatch(/^[a-z][a-z0-9]{3}$/)
    const again = await browser.request('POST', '/api/v1/domains/suggest-subdomains', { name: 'gmail.com', count: 3 })
    expect(again.body).toHaveLength(3)
  })

  it('3. adds a domain and produces its DNS records', async () => {
    const res = await browser.request('POST', '/api/v1/domains', { name: domainName, emailProviderId: state.smtpProviderId, receivingEnabled: true, receivingProviderId: state.webhookProviderId })
    expect(res.status, JSON.stringify(res.body)).toBe(201)
    state.domainId = res.body.id
    expect(res.body.records.some((r: any) => r.purpose === 'dmarc')).toBe(true)
  })

  it('6. verifies DNS records (unpublished records stay pending)', async () => {
    const res = await browser.request('POST', `/api/v1/domains/${state.domainId}/check`)
    expect(res.status).toBe(200)
    expect(res.body.records.every((r: any) => ['pending', 'invalid', 'valid', 'conflict'].includes(r.status))).toBe(true)
  })

  it('7-8. creates an identity with a new mailbox, and an alias', async () => {
    const res = await browser.request('POST', '/api/v1/identities', { address: `jobs@${domainName}`, mode: 'send_receive', createMailbox: `recruitment-${tag}` })
    expect(res.status, JSON.stringify(res.body)).toBe(201)
    state.identityId = res.body.id
    state.mailboxId = res.body.mailboxId
    expect(state.mailboxId).toBeTruthy()
    const other = await browser.request('POST', '/api/v1/identities', { address: `support@${domainName}`, mode: 'send_receive', createMailbox: `support-${tag}` })
    state.otherIdentityId = other.body.id
    state.otherMailboxId = other.body.mailboxId
    const alias = await browser.request('POST', '/api/v1/aliases', { address: `careers@${domainName}`, identityId: state.identityId })
    expect(alias.status).toBe(201)
  })

  it('9. generates scoped SMTP gateway credentials', async () => {
    const res = await browser.request('POST', '/api/v1/smtp-credentials', { identityId: state.identityId, type: 'gateway', name: 'e2e' })
    expect(res.status, JSON.stringify(res.body)).toBe(201)
    expect(res.body.credential.allowedSenders).toContain(`jobs@${domainName}`)
    state.credential = res.body.credential
    state.smtpPassword = res.body.password
    const native = await browser.request('POST', '/api/v1/smtp-credentials', { identityId: state.identityId, type: 'native', name: 'native' })
    expect(native.status).toBe(422)
  })

  it('10. sends through the SMTP gateway and the REST API', async () => {
    const transport = nodemailer.createTransport({ host: env.smtpHost, port: env.smtpPort, secure: false, requireTLS: true, tls: { rejectUnauthorized: false }, auth: { user: state.credential.username, pass: state.smtpPassword } })
    const subject = `Gateway ${tag}`
    const info = await transport.sendMail({ from: `jobs@${domainName}`, to: 'candidate@example.org', subject, text: 'Hello from the gateway' })
    expect(info.response).toMatch(/Queued as/)
    await expect(transport.sendMail({ from: `support@${domainName}`, to: 'x@example.org', subject: 'spoof', text: 'x' })).rejects.toThrow()
    const api = await browser.request('POST', '/api/v1/messages/send', { from: `jobs@${domainName}`, to: ['candidate@example.org'], subject: `API ${tag}`, text: 'Hello from the API' }, { 'idempotency-key': `e2e-${tag}` })
    expect(api.status, JSON.stringify(api.body)).toBe(202)
    expect(api.body.status).toBe('queued')
    const sent = await waitFor(async () => {
      const r = await browser.request('GET', `/api/v1/messages/${api.body.id}`)
      return r.body.status === 'sent' ? r.body : null
    })
    expect(sent.providerMessageId).toBeTruthy()
    const delivered = await waitFor(async () => {
      const res = await fetch(`${env.mailpit}/api/v1/search?query=${encodeURIComponent(`subject:"${subject}"`)}`)
      const json = (await res.json()) as { messages: unknown[] }
      return json.messages.length > 0
    })
    expect(delivered).toBe(true)
  })

  it('11-12. receives an email through the signed webhook and stores the raw message', async () => {
    const endpoint = await browser.request('POST', `/api/v1/providers/${state.webhookProviderId}/endpoints/inbound`)
    expect(endpoint.body.secret).toBeTruthy()
    const raw = Buffer.from([`From: Alice <alice@example.org>`, `To: careers@${domainName}`, `Subject: Application ${tag}`, `Message-ID: <app-${tag}@example.org>`, 'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary="b"', '', '--b', 'Content-Type: text/plain', '', 'Please find my CV attached.', '--b', 'Content-Type: application/pdf; name="cv.pdf"', 'Content-Disposition: attachment; filename="cv.pdf"', 'Content-Transfer-Encoding: base64', '', Buffer.from('%PDF-1.4 test').toString('base64'), '--b--', ''].join('\r\n'))
    const ts = Math.floor(Date.now() / 1000)
    const sig = `t=${ts},v1=${createHmac('sha256', endpoint.body.secret).update(`${ts}.`).update(raw).digest('hex')}`
    const post = (signature: string, recipients: string) => fetch(`${BASE}/api/webhooks/inbound/${endpoint.body.id}`, { method: 'POST', headers: { 'content-type': 'message/rfc822', 'x-relaynest-signature': signature, 'x-relaynest-recipients': recipients }, body: raw })
    expect((await post('t=1,v1=bad', `careers@${domainName}`)).status).toBe(401)
    expect((await post(sig, `nobody@${domainName}`)).status).toBe(422)
    const ok = await post(sig, `careers@${domainName}`)
    expect(ok.status).toBe(200)
    const dup = await (await post(sig, `careers@${domainName}`)).json()
    expect(dup.events[0].duplicate).toBe(true)
    const message = await waitFor(async () => {
      const r = await browser.request('GET', '/api/v1/messages', undefined)
      return r.body.data.find((m: any) => m.subject === `Application ${tag}`)
    })
    state.inboundMessageId = message.id
    expect(message.mailboxId).toBe(state.mailboxId)
  })

  it('13. reads the message, its attachment and raw MIME in the application', async () => {
    const detail = await browser.request('GET', `/api/v1/messages/${state.inboundMessageId}`)
    expect(detail.body.textBody).toContain('CV attached')
    expect(detail.body.attachments[0].filename).toBe('cv.pdf')
    const att = await fetch(`${BASE}/api/v1/attachments/${detail.body.attachments[0].id}/download`, { headers: { cookie: [...browser.cookies].map(([k, v]) => `${k}=${v}`).join('; ') } })
    expect(Buffer.from(await att.arrayBuffer()).toString()).toBe('%PDF-1.4 test')
    const raw = await browser.request('GET', `/api/v1/messages/${state.inboundMessageId}/raw`)
    expect(String(raw.body)).toContain(`Application ${tag}`)
  })

  it('14. reads the message through MCP with an identity-restricted token', async () => {
    const created = await browser.request('POST', '/api/v1/tokens', { name: `agent-${tag}`, kind: 'mcp', scopes: ['identities:read', 'mailboxes:read', 'messages:read', 'attachments:read', 'messages:send'], identityIds: [state.identityId], mailboxIds: [state.mailboxId], expiresInDays: 1 })
    expect(created.status).toBe(201)
    state.token = created.body.value
    state.tokenId = created.body.token.id
    const client = new Client({ name: 'e2e', version: '1.0.0' })
    await client.connect(new StreamableHTTPClientTransport(new URL(env.mcpUrl), { requestInit: { headers: { Authorization: `Bearer ${state.token}` } } }))
    const tools = await client.listTools()
    const names = tools.tools.map((t) => t.name)
    expect(names).toContain('read_email')
    expect(names).not.toContain('create_email_identity')
    const read = await client.callTool({ name: 'read_email', arguments: { messageId: state.inboundMessageId } })
    expect(JSON.stringify(read.content)).toContain(`Application ${tag}`)
    const list = await client.callTool({ name: 'list_emails', arguments: {} })
    expect(JSON.stringify(list.content)).not.toContain(state.otherMailboxId)
    const spoof = await client.callTool({ name: 'send_email', arguments: { from: `support@${domainName}`, to: ['x@example.org'], subject: 'no', text: 'no' } })
    expect(spoof.isError).toBe(true)
    await client.close()
  })

  it('15. rotates and revokes credentials and tokens', async () => {
    const rotated = await browser.request('POST', `/api/v1/smtp-credentials/${state.credential.id}/rotate`)
    expect(rotated.body.password).not.toBe(state.smtpPassword)
    const transport = (pass: string) => nodemailer.createTransport({ host: env.smtpHost, port: env.smtpPort, secure: false, requireTLS: true, tls: { rejectUnauthorized: false }, auth: { user: state.credential.username, pass } })
    await expect(transport(state.smtpPassword).verify()).rejects.toThrow()
    await expect(transport(rotated.body.password).verify()).resolves.toBe(true)
    await browser.request('POST', `/api/v1/smtp-credentials/${state.credential.id}/revoke`)
    await expect(transport(rotated.body.password).verify()).rejects.toThrow()
    await browser.request('POST', `/api/v1/tokens/${state.tokenId}/revoke`)
    const denied = await fetch(`${BASE}/api/v1/token/self`, { headers: { authorization: `Bearer ${state.token}` } })
    expect(denied.status).toBe(401)
  })
})
