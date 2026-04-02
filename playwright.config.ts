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
    trace: 'on-first-retry'
  },
  projects: [
    {
      name: 'e2e',
      // Extension-specific persistent context setup lives in the fixture helper
      // and should be consumed explicitly by Task 8 tests.
      testMatch: /.*\.(spec|test)\.ts$/
    }
  ]
});
