import { expect, test, chromium, type BrowserContext, type Page } from '@playwright/test';
import { readFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  getCookieFixtureOrigin,
  getExtensionDistDir,
  launchExtensionContext
} from '../fixtures/cookie-test-server';

type ExtensionRuntime = {
  assertionPage: Page;
  context: BrowserContext;
  userDataDir: string;
};

type ChromePreferences = {
  extensions?: {
    settings?: Record<
      string,
      {
        manifest?: {
          name?: string;
        };
        path?: string;
      }
    >;
  };
};

const EXTENSION_NAME = 'UX Browser Plugin Helper';
const COOKIE_HEADER_TEXT =
  'sessionId=fixture-session-123; theme=light-mode; csrfToken=fixture-csrf-456';

function sleep(ms: number): Promise<void> {
  return new Promise((resolvePromise) => {
    setTimeout(resolvePromise, ms);
  });
}

async function resolveExtensionId(userDataDir: string): Promise<string> {
  const preferencesPath = resolve(userDataDir, 'Default', 'Preferences');
  const expectedDistDir = getExtensionDistDir();

  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      const preferences = JSON.parse(
        await readFile(preferencesPath, 'utf8')
      ) as ChromePreferences;
      const settings = preferences.extensions?.settings ?? {};

      for (const [extensionId, extensionState] of Object.entries(settings)) {
        if (
          extensionState.path === expectedDistDir ||
          extensionState.manifest?.name === EXTENSION_NAME
        ) {
          return extensionId;
        }
      }
    } catch {
      // Keep polling while Chromium initializes the profile metadata.
    }

    await sleep(250);
  }

  throw new Error('Unable to resolve the unpacked extension id from Chromium preferences.');
}

async function openPopupForActivePage(
  assertionPage: Page,
  userDataDir: string,
  targetUrl: string
): Promise<Page> {
  await assertionPage.goto(targetUrl, { waitUntil: 'domcontentloaded' });

  const extensionId = await resolveExtensionId(userDataDir);
  const popupPage = await assertionPage.context().newPage();
  await popupPage.goto(`chrome-extension://${extensionId}/popup.html`, {
    waitUntil: 'domcontentloaded'
  });

  // Keep the site page as the active tab, then rerun popup boot logic from a background tab.
  await assertionPage.bringToFront();
  await popupPage.reload({ waitUntil: 'domcontentloaded' });

  return popupPage;
}

async function readClipboard(page: Page): Promise<string> {
  return await page.evaluate(async () => {
    return await navigator.clipboard.readText();
  });
}

async function createRuntime(options?: {
  userDataDir?: string;
  patchClipboardFailure?: boolean;
}): Promise<ExtensionRuntime> {
  const assertionOrigin = getCookieFixtureOrigin();
  const contextFixture = await launchExtensionContext(chromium, {
    assertionOrigin,
    userDataDir: options?.userDataDir
  });

  if (options?.patchClipboardFailure) {
    await contextFixture.context.addInitScript(() => {
      const originalClipboard = navigator.clipboard;
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          ...originalClipboard,
          writeText: async () => {
            throw new Error('clipboard blocked for test');
          }
        }
      });
    });
  }

  return {
    assertionPage: contextFixture.assertionPage,
    context: contextFixture.context,
    userDataDir: contextFixture.userDataDir
  };
}

async function disposeRuntime(runtime: ExtensionRuntime): Promise<void> {
  await runtime.context.close();
  await rm(runtime.userDataDir, { recursive: true, force: true });
}

test.describe('extension popup e2e', () => {
  test('fixture smoke: copies cookies from a logged-in page', async () => {
    const runtime = await createRuntime();

    try {
      const fixtureOrigin = getCookieFixtureOrigin();
      const popupPage = await openPopupForActivePage(
        runtime.assertionPage,
        runtime.userDataDir,
        `${fixtureOrigin}/with-cookies`
      );

      await expect(popupPage.locator('#status')).toHaveValue(
        /已复制 3 个 Cookie/
      );
      await expect(popupPage.locator('#count')).toHaveText('3');
      await expect(popupPage.locator('#manual-copy-section')).toBeHidden();

      await expect.poll(async () => await readClipboard(runtime.assertionPage)).toBe(
        COOKIE_HEADER_TEXT
      );
    } finally {
      await disposeRuntime(runtime);
    }
  });

  test('shows a no-cookies failure for a page without cookies', async () => {
    const runtime = await createRuntime();

    try {
      const fixtureOrigin = getCookieFixtureOrigin();
      const popupPage = await openPopupForActivePage(
        runtime.assertionPage,
        runtime.userDataDir,
        `${fixtureOrigin}/without-cookies`
      );

      await expect(popupPage.locator('#status')).toHaveValue(
        /当前页面没有可复制的 Cookie/
      );
      await expect(popupPage.locator('#count')).toHaveText('—');
      await expect(popupPage.locator('#manual-copy-section')).toBeHidden();
    } finally {
      await disposeRuntime(runtime);
    }
  });

  test('shows an unsupported-page failure for about:blank', async () => {
    const runtime = await createRuntime();

    try {
      const popupPage = await openPopupForActivePage(
        runtime.assertionPage,
        runtime.userDataDir,
        'about:blank'
      );

      await expect(popupPage.locator('#status')).toHaveValue(
        /当前页面不支持读取 Cookie/
      );
      await expect(popupPage.locator('#count')).toHaveText('—');
      await expect(popupPage.locator('#manual-copy-section')).toBeHidden();
    } finally {
      await disposeRuntime(runtime);
    }
  });

  test('keeps manual copy text visible when clipboard write fails', async () => {
    const runtime = await createRuntime({
      patchClipboardFailure: true
    });

    try {
      const fixtureOrigin = getCookieFixtureOrigin();
      const popupPage = await openPopupForActivePage(
        runtime.assertionPage,
        runtime.userDataDir,
        `${fixtureOrigin}/with-cookies`
      );

      await expect(popupPage.locator('#status')).toHaveValue(
        /读取成功，但复制失败/
      );
      await expect(popupPage.locator('#count')).toHaveText('3');
      await expect(popupPage.locator('#manual-copy-section')).toBeVisible();
      await expect(popupPage.locator('#manual-copy')).toHaveValue(
        COOKIE_HEADER_TEXT
      );
    } finally {
      await disposeRuntime(runtime);
    }
  });
});
