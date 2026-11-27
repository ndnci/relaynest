import { expect, test } from '@playwright/test'

const email = process.env.E2E_ADMIN_EMAIL ?? 'e2e-admin@example.com'
const password = process.env.E2E_ADMIN_PASSWORD ?? 'e2e-password-123456'
const shots = process.env.E2E_SCREENSHOTS

const PAGES: Array<[string, RegExp]> = [
  ['/overview', /Overview/],
  ['/domains', /Domains/],
  ['/domains/new', /Add a domain/],
  ['/identities', /Email identities/],
  ['/inbox', /Inbox/],
  ['/mailboxes', /Mailboxes/],
  ['/smtp', /SMTP credentials/],
  ['/providers', /Providers/],
  ['/storage', /Storage/],
  ['/mcp', /MCP/],
  ['/settings', /Settings/],
]

test('signs in and renders every section without errors', async ({ page }, info) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  // next-intl reports untranslated keys as console errors.
  page.on('console', (m) => m.type() === 'error' && /MISSING_MESSAGE|FORMATTING_ERROR/.test(m.text()) && errors.push(m.text()))
  await page.goto('/login')
  await page.getByLabel('Email').fill(email)
  await page.getByRole('textbox', { name: 'Password' }).fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/overview/)
  for (const [path, heading] of PAGES) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 2, name: heading })).toBeVisible()
    await expect(page.getByText('Could not load data')).toHaveCount(0)
    if (shots) await page.screenshot({ path: `${shots}/${info.project.name}${path.replace(/\//g, '_')}.png`, fullPage: true })
  }
  expect(errors).toEqual([])
})

test('domain wizard detects existing MX and offers random subdomains', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill(email)
  await page.getByRole('textbox', { name: 'Password' }).fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/overview/)
  await page.goto('/domains/new')
  await page.getByLabel('Domain or subdomain').fill('gmail.com')
  await page.getByRole('button', { name: 'Run diagnostic' }).click()
  await expect(page.getByText('Existing email service detected')).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText('Recommended: use a dedicated subdomain')).toBeVisible()
  await expect(page.locator('text=/^[a-z][a-z0-9]{3}\\.gmail\\.com$/').first()).toBeVisible()
})
