import { defineConfig, devices } from '@playwright/test'

/**
 * End-to-end tests run against the production build (`vite preview`), the same bundle that gets deployed.
 * Locally you can reuse an installed browser instead of downloading one: PW_CHANNEL=chrome npm run test:e2e
 * Set PW_SKIP_BUILD=1 when dist/ is already fresh (CI builds it in an earlier step).
 */
const channel = process.env.PW_CHANNEL || undefined
const port = 4173

export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    trace: 'retain-on-failure',
    locale: 'ru-RU',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel } },
    { name: 'mobile', use: { ...devices['Pixel 7'], channel } },
    // The most common narrow Android width.
    { name: 'mobile-360', use: { ...devices['Galaxy S8'], channel } },
  ],
  webServer: {
    command: process.env.PW_SKIP_BUILD ? 'npm run preview' : 'npm run build && npm run preview',
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
