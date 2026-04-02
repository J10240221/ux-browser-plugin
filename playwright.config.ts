import { defineConfig } from '@playwright/test';
import {
  getClipboardPermissions,
  getExtensionLaunchArgs
} from './tests/fixtures/cookie-test-server';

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
    trace: 'on-first-retry',
    headless: false,
    channel: 'chromium',
    permissions: getClipboardPermissions(),
    launchOptions: {
      args: getExtensionLaunchArgs()
    }
  },
  projects: [
    {
      name: 'e2e',
      // Extension E2E should use chromium.launchPersistentContext() with the
      // baseline exported from tests/fixtures/cookie-test-server.ts so the
      // unpacked dist/ extension loads via --disable-extensions-except and
      // --load-extension in a headful browser.
      testMatch: /.*\.(spec|test)\.ts$/
    }
  ]
});
