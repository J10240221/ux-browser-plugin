import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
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
      // Default Playwright-managed Chromium; extension-specific persistent
      // context flows can opt into launchPersistentContext inside test files.
      testMatch: /.*\.(spec|test)\.ts$/
    }
  ]
});
