#!/usr/bin/env node
/**
 * Screenshots of the README and the documentation, in English, light and dark.
 *
 *   node scripts/screenshots/capture.mjs OUT_DIR
 *
 * Runs against a fresh Relaynest instance whose first account already exists (the Screenshots
 * workflow starts the all-in-one image and Mailpit as in the e2e-all-in-one CI job). Signs in
 * through the login page, as the UI e2e test does, fills the workspace with fictional data
 * through the real HTTP API (an SMTP provider pointing at Mailpit, an inbound webhook, domains,
 * mailboxes, identities, SMTP credentials, messages sent and received) and captures each screen.
 *
 * Environment:
 *   RELAYNEST_URL        the web application (default http://localhost:3000)
 *   RELAYNEST_EMAIL      the first account's email (default alex@acme.example)
 *   RELAYNEST_PASSWORD   its password
 *   SMTP_SINK_HOST/PORT  Mailpit's SMTP server as seen by the API (default mailpit:1025)
 *
 * Uses the Playwright version of the e2e package (pnpm install --filter @relaynest/e2e).
 */
import { createHmac } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const require = createRequire(new URL('../../e2e/package.json', import.meta.url))
const { chromium, expect } = require('@playwright/test')

const out = process.argv[2]
if (!out) {
  console.error('usage: capture.mjs OUT_DIR')
  process.exit(2)
}
const BASE = process.env.RELAYNEST_URL ?? 'http://localhost:3000'
const email = process.env.RELAYNEST_EMAIL ?? 'alex@acme.example'
const password = process.env.RELAYNEST_PASSWORD
const sink = {
  host: process.env.SMTP_SINK_HOST ?? 'mailpit',
  port: Number(process.env.SMTP_SINK_PORT ?? 1025),
}
if (!password) {
  console.error('RELAYNEST_PASSWORD is required')
  process.exit(2)
}

// The size of the screenshots the README has always shown: 1440 × 900 CSS pixels, saved as
// 1600 × 1000 images.
const CONTEXT = {
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 10 / 9,
  locale: 'en-US',
  timezoneId: 'UTC',
  baseURL: BASE,
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// Two captures of the same commit must be identical, or every pull request would show its
// screens as changed. The browser's clock is fixed, and the times the API returns (creation,
// checks, verification, the day of the volume chart) are moved next to it in the same order:
// everything happened a few minutes before NOW, on the same day.
const NOW = new Date('2026-12-01T10:00:00Z')
const SHIFTED = NOW.getTime() - 3 * 60_000
const DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:?\d{2})$/
const DATE = /^\d{4}-\d{2}-\d{2}$/

function pinTimes(body) {
  const found = new Set()
  const collect = (value) => {
    if (typeof value === 'string' && DATETIME.test(value)) found.add(value)
    else if (value && typeof value === 'object') Object.values(value).forEach(collect)
  }
  collect(body)
  // The n-th distinct time of the response, oldest first, becomes SHIFTED + n seconds.
  const order = [...found].sort((a, b) => Date.parse(a) - Date.parse(b))
  const pinned = new Map(
    order.map((value, n) => [value, new Date(SHIFTED + n * 1000).toISOString()])
  )
  const rewrite = (value) => {
    if (typeof value === 'string') {
      if (pinned.has(value)) return pinned.get(value)
      if (DATE.test(value)) return NOW.toISOString().slice(0, 10)
      return value
    }
    if (Array.isArray(value)) return value.map(rewrite)
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rewrite(v)]))
    }
    return value
  }
  return rewrite(body)
}

async function pinClock(context) {
  await context.clock.setFixedTime(NOW)
  await context.route('**/api/v1/**', async (route) => {
    const response = await route.fetch()
    if (!(response.headers()['content-type'] ?? '').includes('application/json')) {
      return route.fulfill({ response })
    }
    const text = await response.text()
    if (!text) return route.fulfill({ response })
    await route.fulfill({ response, json: pinTimes(JSON.parse(text)) })
  })
}

/** Calls the API through the web proxy with the browser's session cookie and XSRF token. */
function apiClient(context) {
  return async function api(method, path, data, headers = {}) {
    const cookies = await context.cookies(BASE)
    const xsrf = cookies.find((c) => c.name === 'XSRF-TOKEN')?.value
    const response = await context.request.fetch(`/api/v1${path}`, {
      method,
      data,
      headers: {
        accept: 'application/json',
        ...(xsrf ? { 'x-xsrf-token': decodeURIComponent(xsrf) } : {}),
        ...headers,
      },
    })
    const text = await response.text()
    if (!response.ok()) throw new Error(`${method} ${path}: ${response.status()} ${text}`)
    return text ? JSON.parse(text) : undefined
  }
}

async function waitFor(check, what, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const value = await check()
    if (value) return value
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`)
    await sleep(500)
  }
}

/** A plain text message as an inbound provider would deliver it. */
function rawMessage({ from, to, subject, date, id, body }) {
  return Buffer.from(
    [
      `From: ${from}`,
      `To: ${to}`,
      `Subject: ${subject}`,
      `Date: ${date.toUTCString()}`,
      `Message-ID: <${id}>`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=utf-8',
      '',
      body,
      '',
    ].join('\r\n')
  )
}

async function seed(context) {
  const api = apiClient(context)

  // Providers: sending through Mailpit, receiving through Relaynest's signed webhook.
  const relay = await api('POST', '/providers', {
    kind: 'email',
    providerKey: 'generic-smtp',
    name: 'Outbound relay',
    config: { host: sink.host, port: sink.port, security: 'none' },
  })
  const inbound = await api('POST', '/providers', {
    kind: 'email',
    providerKey: 'generic-webhook',
    name: 'Inbound webhook',
    config: {},
  })
  for (const provider of [relay, inbound]) {
    const test = await api('POST', `/providers/${provider.id}/test`)
    if (!test.ok) throw new Error(`${provider.name}: ${JSON.stringify(test)}`)
  }
  const storage = await api('GET', '/providers?kind=storage')
  for (const provider of storage.data ?? storage)
    await api('POST', `/providers/${provider.id}/test`)

  // Domains (reserved .example names): their DNS records are listed, and stay pending since
  // nobody can publish them.
  const domain = await api('POST', '/domains', {
    name: 'acme.example',
    emailProviderId: relay.id,
    receivingEnabled: true,
    receivingProviderId: inbound.id,
  })
  await api('POST', '/domains', {
    name: 'acme-store.example',
    emailProviderId: relay.id,
    receivingEnabled: false,
  })
  await api('POST', `/domains/${domain.id}/check`)

  const support = await api('POST', '/mailboxes', {
    name: 'Support team',
    description: 'Customer questions, orders and billing replies',
  })
  const security = await api('POST', '/mailboxes', {
    name: 'Security reports',
    description: 'Vulnerability reports and abuse notices',
  })

  const identities = {}
  for (const [address, displayName, mode, mailboxId] of [
    ['billing@acme.example', 'Acme Billing', 'send_only', null],
    ['hello@acme.example', 'Acme', 'send_receive', support.id],
    ['no-reply@acme.example', 'Acme', 'send_only', null],
    ['security@acme.example', 'Acme Security', 'receive_only', security.id],
    ['support@acme.example', 'Acme Support', 'send_receive', support.id],
    ['orders@acme-store.example', 'Acme Store', 'send_only', null],
  ]) {
    identities[address] = await api('POST', '/identities', {
      address,
      displayName,
      mode,
      mailboxId,
    })
  }
  await api('POST', '/aliases', {
    address: 'sales@acme.example',
    identityId: identities['hello@acme.example'].id,
  })
  await api('POST', '/aliases', {
    address: 'help@acme.example',
    identityId: identities['support@acme.example'].id,
  })

  for (const [address, name] of [
    ['no-reply@acme.example', 'Transactional app'],
    ['billing@acme.example', 'Billing service'],
    ['hello@acme.example', 'Website contact form'],
  ]) {
    await api('POST', '/smtp-credentials', {
      identityId: identities[address].id,
      type: 'gateway',
      name,
    })
  }

  // Mail sent through the API: delivered to Mailpit by the SMTP provider.
  const sent = []
  for (const [index, [from, to, subject]] of [
    ['no-reply@acme.example', 'jordan.lee@example.org', 'Confirm your email address'],
    ['no-reply@acme.example', 'sam.rivera@example.net', 'Your password was changed'],
    ['billing@acme.example', 'finance@globex.example', 'Invoice INV-2041 is available'],
    ['billing@acme.example', 'kim.nguyen@example.org', 'Payment received, thank you'],
    ['hello@acme.example', 'jordan.lee@example.org', 'Welcome to Acme'],
    ['support@acme.example', 'sam.rivera@example.net', 'Re: Delivery date for order 1187'],
    ['orders@acme-store.example', 'kim.nguyen@example.org', 'Order 1192 has shipped'],
  ].entries()) {
    const message = await api(
      'POST',
      '/messages/send',
      { from, to: [to], subject, text: `${subject}.\n\nThe Acme team` },
      { 'idempotency-key': `screenshots-${index}` }
    )
    sent.push(message.id)
  }
  for (const id of sent) {
    await waitFor(async () => {
      const message = await api('GET', `/messages/${id}`)
      if (message.status === 'failed') throw new Error(`Message ${id} failed`)
      return message.status === 'sent'
    }, `message ${id} to be sent`)
  }

  // Mail received through the signed inbound webhook, as a provider would post it.
  const endpoint = await api('POST', `/providers/${inbound.id}/endpoints/inbound`)
  const received = [
    ['Jordan Lee <jordan.lee@example.org>', 'support@acme.example', 'Order 1187 has not arrived'],
    ['Sam Rivera <sam.rivera@example.net>', 'sales@acme.example', 'Quote for 40 seats'],
    ['Kim Nguyen <kim.nguyen@example.org>', 'hello@acme.example', 'Partnership idea'],
    ['Robin Park <robin@globex.example>', 'security@acme.example', 'Report: open redirect'],
  ]
  for (const [index, [from, to, subject]] of received.entries()) {
    const raw = rawMessage({
      from,
      to,
      subject,
      date: new Date(Date.now() - (received.length - index) * 7 * 60_000),
      id: `screenshots-${index}@example.org`,
      body: `Hello,\n\n${subject}.\n\nBest regards`,
    })
    const ts = Math.floor(Date.now() / 1000)
    const signature = createHmac('sha256', endpoint.secret)
      .update(`${ts}.`)
      .update(raw)
      .digest('hex')
    const response = await context.request.post(`/api/webhooks/inbound/${endpoint.id}`, {
      headers: {
        'content-type': 'message/rfc822',
        'x-relaynest-signature': `t=${ts},v1=${signature}`,
        'x-relaynest-recipients': to,
      },
      data: raw,
    })
    if (!response.ok()) throw new Error(`Inbound ${subject}: ${response.status()}`)
  }
  await waitFor(async () => {
    const messages = await api('GET', '/messages?direction=inbound')
    const subjects = new Set((messages.data ?? []).map((m) => m.subject))
    return received.every(([, , subject]) => subjects.has(subject))
  }, 'the received messages to be stored')
  await waitFor(async () => {
    const overview = await api('GET', '/overview')
    return overview.pipeline.pendingEvents === 0
  }, 'the inbound pipeline to finish')

  return { domainId: domain.id }
}

async function settle(page) {
  await page.waitForLoadState('networkidle')
  await expect(page.getByText('Could not load data')).toHaveCount(0)
  // Charts and transitions finish; fonts are loaded.
  await page.evaluate(() => document.fonts.ready)
  await sleep(800)
}

async function capture(page, name, theme) {
  await page.mouse.move(0, CONTEXT.viewport.height - 1)
  await page.screenshot({
    path: join(out, `${name}-${theme}.png`),
    animations: 'disabled',
    caret: 'hide',
  })
  console.log(`${name}-${theme}.png`)
}

async function main() {
  mkdirSync(out, { recursive: true })
  const browser = await chromium.launch()

  // Sign in through the login page, as e2e/ui/navigation.spec.ts does.
  const session = await browser.newContext(CONTEXT)
  const login = await session.newPage()
  await login.goto('/login')
  await login.getByLabel('Email').fill(email)
  await login.getByRole('textbox', { name: 'Password' }).fill(password)
  await login.getByRole('button', { name: 'Sign in' }).click()
  await expect(login).toHaveURL(/\/overview/, { timeout: 30_000 })

  const { domainId } = await seed(session)
  const storageState = await session.storageState()
  await session.close()

  const screens = [
    ['overview', '/overview', 'Overview'],
    ['identities', '/identities', 'Email identities'],
    ['domain', `/domains/${domainId}`, 'acme.example'],
    ['providers', '/providers', 'Providers'],
    ['smtp', '/smtp', 'SMTP credentials'],
  ]
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({ ...CONTEXT, colorScheme: theme, storageState })
    // The theme picked with the header's toggle, as a user would (Mantine keeps it there).
    await context.addInitScript((scheme) => {
      localStorage.setItem('mantine-color-scheme-value', scheme)
    }, theme)
    await pinClock(context)
    const page = await context.newPage()
    for (const [name, path, heading] of screens) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 2, name: heading })).toBeVisible({
        timeout: 30_000,
      })
      await settle(page)
      await capture(page, name, theme)
    }
    // The Quick actions launcher, opened over the overview.
    await page.goto('/overview')
    await expect(page.getByRole('heading', { level: 2, name: 'Overview' })).toBeVisible()
    await settle(page)
    await page.getByRole('button', { name: 'Quick actions' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await sleep(800)
    await capture(page, 'quick-actions', theme)
    await context.close()
  }
  await browser.close()
}

await main()
