import { expect, test, chromium, type BrowserContext, type Page } from '@playwright/test';
import { rm } from 'node:fs/promises';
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

type ExtensionsPageItem = {
  id: string;
  name: string;
  path?: string;
};

const EXTENSION_NAME = 'UX Browser Plugin Helper';
const POPUP_PATH = 'src/popup/popup.html';
const COOKIE_HEADER_TEXT =
  'sessionId=fixture-session-123; theme=light-mode; csrfToken=fixture-csrf-456';

async function resolveExtensionId(context: BrowserContext): Promise<string> {
  const expectedDistDir = getExtensionDistDir();
  const extensionsPage = await context.newPage();

  try {
    await extensionsPage.goto('chrome://extensions/', {
      waitUntil: 'domcontentloaded'
    });

    await expect
      .poll(async () => {
        const items = await extensionsPage.evaluate(() => {
          const manager = document.querySelector('extensions-manager');
          const itemList = manager?.shadowRoot?.querySelector('extensions-item-list');
          const listRoot = itemList?.shadowRoot;
          const items = listRoot
            ? Array.from(listRoot.querySelectorAll('extensions-item'))
            : [];

          return items.map((item) => {
            const extensionItem = item as HTMLElement & {
              data?: {
                id?: string;
                name?: string;
                path?: string;
              };
            };

            return {
              id: extensionItem.data?.id ?? '',
              name: extensionItem.data?.name ?? '',
              path: extensionItem.data?.path
            };
          });
        });

        return items.length;
      })
      .toBeGreaterThan(0);

    const items = (await extensionsPage.evaluate(() => {
      const manager = document.querySelector('extensions-manager');
      const itemList = manager?.shadowRoot?.querySelector('extensions-item-list');
      const listRoot = itemList?.shadowRoot;
      const items = listRoot
        ? Array.from(listRoot.querySelectorAll('extensions-item'))
        : [];

      return items.map((item) => {
        const extensionItem = item as HTMLElement & {
          data?: {
            id?: string;
            name?: string;
            path?: string;
          };
        };

        return {
          id: extensionItem.data?.id ?? '',
          name: extensionItem.data?.name ?? '',
          path: extensionItem.data?.path
        };
      });
    })) as ExtensionsPageItem[];

    const matchingItem = items.find((item) => {
      return item.path === expectedDistDir || item.name === EXTENSION_NAME;
    });

    if (!matchingItem?.id) {
      throw new Error('Unable to resolve the unpacked extension id from chrome://extensions.');
    }

    return matchingItem.id;
  } finally {
    await extensionsPage.close();
  }
}

async function openPopupForActivePage(
  assertionPage: Page,
  targetUrl: string
): Promise<Page> {
  await assertionPage.goto(targetUrl, { waitUntil: 'domcontentloaded' });

  const extensionId = await resolveExtensionId(assertionPage.context());
  const popupPage = await assertionPage.context().newPage();
  await popupPage.goto(`chrome-extension://${extensionId}/${POPUP_PATH}`, {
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
        `${fixtureOrigin}/with-cookies`
      );

      await expect(popupPage.locator('#status')).toHaveValue(
        /已复制 3 个 Cookie/
      );
      await expect(popupPage.locator('#count')).toHaveText('3');
      await expect(popupPage.locator('#manual-copy-section')).toHaveAttribute(
        'hidden',
        ''
      );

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
        `${fixtureOrigin}/without-cookies`
      );

      await expect(popupPage.locator('#status')).toHaveValue(
        /当前页面没有可复制的 Cookie/
      );
      await expect(popupPage.locator('#count')).toHaveText('—');
      await expect(popupPage.locator('#manual-copy-section')).toHaveAttribute(
        'hidden',
        ''
      );
    } finally {
      await disposeRuntime(runtime);
    }
  });

  test('shows an unsupported-page failure for about:blank', async () => {
    const runtime = await createRuntime();

    try {
      const popupPage = await openPopupForActivePage(
        runtime.assertionPage,
        'about:blank'
      );

      await expect(popupPage.locator('#status')).toHaveValue(
        /当前页面不支持读取 Cookie/
      );
      await expect(popupPage.locator('#count')).toHaveText('—');
      await expect(popupPage.locator('#manual-copy-section')).toHaveAttribute(
        'hidden',
        ''
      );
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
      await expect
        .poll(async () => {
          return await popupPage.locator('#manual-copy').evaluate((element) => {
            if (!(element instanceof HTMLTextAreaElement)) {
              return null;
            }

            return {
              activeElementId: element.ownerDocument.activeElement?.id ?? null,
              selectionEnd: element.selectionEnd,
              selectionStart: element.selectionStart,
              valueLength: element.value.length
            };
          });
        })
        .toEqual({
          activeElementId: 'manual-copy',
          selectionEnd: COOKIE_HEADER_TEXT.length,
          selectionStart: 0,
          valueLength: COOKIE_HEADER_TEXT.length
        });
    } finally {
      await disposeRuntime(runtime);
    }
  });
});
