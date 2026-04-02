import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  globalSetup: './tests/fixtures/cookie-test-server.ts',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: 'list',
  expect: {
    timeout: 5000
  },
  use: {
    browserName: 'chromium',
    headless: false,
    trace: 'on-first-retry'
  },
  projects: [
    {
      name: 'e2e',
      // Extension tests must launch their persistent Chromium context via
      // launchExtensionContext() from the fixture helper instead of Playwright's
      // default per-test browser context.
      testMatch: /.*\.(spec|test)\.ts$/
    }
  ]
});
