import { defineConfig, devices } from '@playwright/test'

/** UI smoke tests against a running stack (E2E_BASE_URL). */
export default defineConfig({
  testDir: './ui',
  timeout: 60_000,
  use: { baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000', screenshot: 'only-on-failure', trace: 'retain-on-failure', launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {} },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
})
