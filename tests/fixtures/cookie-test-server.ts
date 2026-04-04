import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type { BrowserContext, Page } from '@playwright/test';
import { chromium as playwrightChromium } from '@playwright/test';

const FIXTURE_COOKIE_PAIRS = [
  ['sessionId', 'fixture-session-123'],
  ['theme', 'light-mode'],
  ['csrfToken', 'fixture-csrf-456']
] as const;

const FIXTURE_COOKIE_NAMES = FIXTURE_COOKIE_PAIRS.map(([name]) => name);
const CLIPBOARD_PERMISSIONS = ['clipboard-read', 'clipboard-write'] as const;

const E2E_SERVER_ORIGIN_ENV = 'E2E_COOKIE_FIXTURE_ORIGIN';
const E2E_SERVER_PORT_ENV = 'E2E_COOKIE_FIXTURE_PORT';
const E2E_EXTENSION_DIST_ENV = 'E2E_EXTENSION_DIST';
const E2E_EXTENSION_USER_DATA_DIR_ENV = 'E2E_EXTENSION_USER_DATA_DIR';

const currentFileDir = resolve(fileURLToPath(new URL('.', import.meta.url)));
const workspaceRoot = resolve(currentFileDir, '..', '..');
const extensionDistDir = resolve(workspaceRoot, 'dist');

export type CookieFixtureServer = {
  origin: string;
  port: number;
  close: () => Promise<void>;
};

export type PersistentChromiumContextFixture = {
  headless: false;
  userDataDir: string;
  args: string[];
  env: NodeJS.ProcessEnv;
  executablePath: string;
  permissions: string[];
};

export type ExtensionContextFixture = {
  assertionOrigin: string;
  assertionPage: Page;
  context: BrowserContext;
  userDataDir: string;
};

export function getCookieFixtureOrigin(): string {
  return process.env[E2E_SERVER_ORIGIN_ENV] ?? 'http://127.0.0.1:0';
}

export function getCookieFixturePort(): number {
  const configuredPort = process.env[E2E_SERVER_PORT_ENV];
  return configuredPort ? Number(configuredPort) : 0;
}

export function getExtensionDistDir(): string {
  return process.env[E2E_EXTENSION_DIST_ENV] ?? extensionDistDir;
}

export async function ensureExtensionDistExists(): Promise<string> {
  const distDir = getExtensionDistDir();
  await stat(distDir);
  return distDir;
}

export async function createExtensionUserDataDir(): Promise<string> {
  return await mkdtemp(resolve(tmpdir(), 'ux-browser-plugin-helper-e2e-'));
}

export function getExtensionLaunchArgs(distDir = getExtensionDistDir()): string[] {
  return [
    '--disable-crashpad-for-testing',
    `--disable-extensions-except=${distDir}`,
    `--load-extension=${distDir}`
  ];
}

export function getClipboardPermissions(): string[] {
  return [...CLIPBOARD_PERMISSIONS];
}

const CHROMIUM_EXECUTABLE_NAMES = new Set([
  'Google Chrome for Testing',
  'chrome',
  'chrome.exe'
]);

async function findChromiumExecutable(searchRoot: string): Promise<string | null> {
  const entries = await readdir(searchRoot, { withFileTypes: true });

  for (const entry of entries) {
    const entryPath = resolve(searchRoot, entry.name);

    if (entry.isDirectory()) {
      const nestedMatch = await findChromiumExecutable(entryPath);
      if (nestedMatch) {
        return nestedMatch;
      }
      continue;
    }

    if (!entry.isFile() || !CHROMIUM_EXECUTABLE_NAMES.has(entry.name)) {
      continue;
    }

    return entryPath;
  }

  return null;
}

async function resolveAvailableChromiumExecutablePath(): Promise<string> {
  const preferredExecutablePath = playwrightChromium.executablePath();

  try {
    await stat(preferredExecutablePath);
    return preferredExecutablePath;
  } catch {
    const browsersCacheDir = dirname(
      dirname(dirname(dirname(dirname(dirname(preferredExecutablePath)))))
    );

    let browserEntries: string[];
    try {
      browserEntries = await readdir(browsersCacheDir);
    } catch {
      return preferredExecutablePath;
    }

    const chromiumEntries = browserEntries
      .map((entryName) => {
        const match = /^chromium-(\d+)$/.exec(entryName);
        if (!match) {
          return null;
        }

        return {
          entryName,
          version: Number(match[1])
        };
      })
      .filter((entry): entry is { entryName: string; version: number } => entry !== null)
      .sort((left, right) => right.version - left.version);

    for (const entry of chromiumEntries) {
      const executablePath = await findChromiumExecutable(
        resolve(browsersCacheDir, entry.entryName)
      );

      if (!executablePath) {
        continue;
      }

      try {
        await stat(executablePath);
        return executablePath;
      } catch {
        // Try the next available cached Chromium version.
      }
    }
  }

  return preferredExecutablePath;
}

export async function getPersistentChromiumContextFixture(
  userDataDir = process.env[E2E_EXTENSION_USER_DATA_DIR_ENV] ??
    resolve(tmpdir(), 'ux-browser-plugin-helper-e2e-missing-user-data-dir')
): Promise<PersistentChromiumContextFixture> {
  const permissions = getClipboardPermissions();
  const executablePath = await resolveAvailableChromiumExecutablePath();

  return {
    headless: false as const,
    userDataDir,
    args: getExtensionLaunchArgs(),
    env: {
      ...process.env,
      HOME: userDataDir,
      XDG_CONFIG_HOME: userDataDir,
      XDG_CACHE_HOME: userDataDir
    },
    executablePath,
    permissions
  };
}

export async function launchExtensionContext(
  chromium: typeof playwrightChromium,
  {
    assertionOrigin = getCookieFixtureOrigin(),
    userDataDir
  }: {
    assertionOrigin?: string;
    userDataDir?: string;
  } = {}
): Promise<ExtensionContextFixture> {
  const resolvedUserDataDir = userDataDir ?? await createExtensionUserDataDir();
  const fixture = await getPersistentChromiumContextFixture(resolvedUserDataDir);
  const context = await chromium.launchPersistentContext(fixture.userDataDir, {
    headless: fixture.headless,
    args: fixture.args,
    env: fixture.env,
    executablePath: fixture.executablePath
  });

  try {
    await context.grantPermissions(fixture.permissions, {
      origin: assertionOrigin
    });

    const assertionPage = await context.newPage();
    await assertionPage.goto(assertionOrigin, { waitUntil: 'domcontentloaded' });

    return {
      assertionOrigin,
      assertionPage,
      context,
      userDataDir: fixture.userDataDir
    };
  } catch (error) {
    await context.close();
    throw error;
  }
}

function sendHtml(
  response: ServerResponse,
  statusCode: number,
  title: string,
  body: string,
  extraHeaders: Record<string, string | string[]> = {}
): void {
  response.writeHead(statusCode, {
    'Content-Type': 'text/html; charset=utf-8',
    ...extraHeaders
  });
  response.end(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>${title}</title>
  </head>
  <body>
    <main>
      <h1>${title}</h1>
      <p>${body}</p>
    </main>
  </body>
</html>`);
}

function getCookieHeaders(): string[] {
  return FIXTURE_COOKIE_PAIRS.map(
    ([name, value]) => `${name}=${value}; Path=/; SameSite=Lax`
  );
}

function getCookieClearHeaders(): string[] {
  return FIXTURE_COOKIE_NAMES.map(
    (name) =>
      `${name}=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax`
  );
}

function requestHandler(
  request: IncomingMessage,
  response: ServerResponse
): void {
  const requestUrl = new URL(request.url ?? '/', 'http://127.0.0.1');

  if (requestUrl.pathname === '/with-cookies') {
    sendHtml(
      response,
      200,
      'fixture smoke with cookies',
      'This page seeds deterministic cookies for extension E2E assertions.',
      {
        'Set-Cookie': getCookieHeaders()
      }
    );
    return;
  }

  if (requestUrl.pathname === '/without-cookies') {
    sendHtml(
      response,
      200,
      'fixture smoke without cookies',
      'This page intentionally sets no cookies.'
    );
    return;
  }

  if (requestUrl.pathname === '/clear-cookies') {
    sendHtml(
      response,
      200,
      'fixture cookies cleared',
      'Deterministic fixture cookies have been expired for follow-up assertions.',
      {
        'Set-Cookie': getCookieClearHeaders()
      }
    );
    return;
  }

  if (requestUrl.pathname === '/server-error') {
    sendHtml(
      response,
      500,
      'fixture server error',
      'Intentional failure path for E2E error handling checks.'
    );
    return;
  }

  sendHtml(
    response,
    404,
    'fixture not found',
    `No fixture route is defined for ${requestUrl.pathname}.`
  );
}

export async function startCookieFixtureServer(
  port = getCookieFixturePort()
): Promise<CookieFixtureServer> {
  const server = createServer(requestHandler);

  await new Promise<void>((resolvePromise, rejectPromise) => {
    server.once('error', rejectPromise);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', rejectPromise);
      resolvePromise();
    });
  });

  const address = server.address();
  if (!address || typeof address === 'string') {
    await new Promise<void>((resolvePromise, rejectPromise) => {
      server.close((error) => {
        if (error) {
          rejectPromise(error);
          return;
        }

        resolvePromise();
      });
    });
    throw new Error('Cookie fixture server did not expose a numeric port.');
  }

  const fixtureServer: CookieFixtureServer = {
    origin: `http://127.0.0.1:${address.port}`,
    port: address.port,
    close: async () => {
      await new Promise<void>((resolvePromise, rejectPromise) => {
        server.close((error) => {
          if (error) {
            rejectPromise(error);
            return;
          }

          resolvePromise();
        });
      });
    }
  };

  process.env[E2E_SERVER_ORIGIN_ENV] = fixtureServer.origin;
  process.env[E2E_SERVER_PORT_ENV] = String(fixtureServer.port);

  return fixtureServer;
}

async function runCommand(command: string, args: string[]): Promise<void> {
  await new Promise<void>((resolvePromise, rejectPromise) => {
    const child = spawn(command, args, {
      cwd: workspaceRoot,
      stdio: 'inherit'
    });

    child.once('error', (error) => {
      rejectPromise(
        new Error(`Failed to start ${command} ${args.join(' ')}: ${error.message}`)
      );
    });

    child.once('exit', (code, signal) => {
      if (code === 0) {
        resolvePromise();
        return;
      }

      rejectPromise(
        new Error(
          `${command} ${args.join(' ')} exited with code ${code ?? 'null'}${signal ? ` (signal: ${signal})` : ''}.`
        )
      );
    });
  });
}

async function buildExtensionForE2E(): Promise<string> {
  if (process.env[E2E_EXTENSION_DIST_ENV]) {
    return await ensureExtensionDistExists();
  }

  const pnpmCommand = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
  await runCommand(pnpmCommand, ['build']);
  return await ensureExtensionDistExists();
}

export default async function globalSetup(): Promise<() => Promise<void>> {
  let userDataDir: string | undefined;
  let fixtureServer: CookieFixtureServer | undefined;

  try {
    const distDir = await buildExtensionForE2E();
    userDataDir = await createExtensionUserDataDir();
    fixtureServer = await startCookieFixtureServer();

    process.env[E2E_EXTENSION_DIST_ENV] = distDir;
    process.env[E2E_EXTENSION_USER_DATA_DIR_ENV] = userDataDir;

    return async () => {
      if (fixtureServer) {
        await fixtureServer.close();
      }

      if (userDataDir) {
        await rm(userDataDir, { recursive: true, force: true });
      }
    };
  } catch (error) {
    if (fixtureServer) {
      await fixtureServer.close();
    }

    if (userDataDir) {
      await rm(userDataDir, { recursive: true, force: true });
    }

    throw error;
  }
}
