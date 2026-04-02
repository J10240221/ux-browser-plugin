import { COPY_ERROR_CODES, type CopyErrorCode } from './errors';
import { formatAsCookieHeader, type CookieLike } from './formatters';
import { getCurrentWindowActiveTab as getCurrentWindowActiveTabFromChrome } from '../adapters/tabs';
import { getCookiesForUrl as getCookiesForUrlFromChrome } from '../adapters/cookies';
import { writeTextToClipboard as writeTextToClipboardFromClipboard } from '../adapters/clipboard';

export type CopyCurrentTabCookiesTab = Awaited<
  ReturnType<typeof getCurrentWindowActiveTabFromChrome>
>;

export type CopyCurrentTabCookiesDependencies = {
  getActiveTab: () => Promise<CopyCurrentTabCookiesTab | null | undefined> | CopyCurrentTabCookiesTab | null | undefined;
  getCookiesForUrl: (url: string) => Promise<CookieLike[]> | CookieLike[];
  writeClipboardText: (text: string) => Promise<void> | void;
};

const defaultCopyCurrentTabCookiesDependencies: CopyCurrentTabCookiesDependencies = {
  getActiveTab: getCurrentWindowActiveTabFromChrome,
  getCookiesForUrl: getCookiesForUrlFromChrome,
  writeClipboardText: writeTextToClipboardFromClipboard
};

export type CopyCurrentTabCookiesSuccessResult = {
  status: 'success';
  text: string;
  count: number;
};

export type CopyCurrentTabCookiesErrorResult = {
  status: 'error';
  errorCode: Exclude<
    CopyErrorCode,
    typeof COPY_ERROR_CODES.ClipboardWriteFailed
  >;
};

export type CopyCurrentTabCookiesClipboardFailureResult = {
  status: 'clipboard-failed';
  errorCode: typeof COPY_ERROR_CODES.ClipboardWriteFailed;
  text: string;
  count: number;
};

export type CopyCurrentTabCookiesResult =
  | CopyCurrentTabCookiesSuccessResult
  | CopyCurrentTabCookiesErrorResult
  | CopyCurrentTabCookiesClipboardFailureResult;

function isWebUrl(url: string): boolean {
  try {
    const parsedUrl = new URL(url);
    return parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:';
  } catch {
    return false;
  }
}

export async function copyCurrentTabCookies(
  dependencies: CopyCurrentTabCookiesDependencies
): Promise<CopyCurrentTabCookiesResult> {
  let tab: CopyCurrentTabCookiesTab | null | undefined;

  try {
    tab = await dependencies.getActiveTab();
  } catch {
    return {
      status: 'error',
      errorCode: COPY_ERROR_CODES.ActiveTabQueryFailed
    };
  }

  if (!tab?.url) {
    return {
      status: 'error',
      errorCode: COPY_ERROR_CODES.MissingTabUrl
    };
  }

  if (!isWebUrl(tab.url)) {
    return {
      status: 'error',
      errorCode: COPY_ERROR_CODES.UnsupportedPage
    };
  }

  let cookies: CookieLike[];

  try {
    cookies = await dependencies.getCookiesForUrl(tab.url);
  } catch {
    return {
      status: 'error',
      errorCode: COPY_ERROR_CODES.CookieReadFailed
    };
  }

  if (cookies.length === 0) {
    return {
      status: 'error',
      errorCode: COPY_ERROR_CODES.NoCookies
    };
  }

  const text = formatAsCookieHeader(cookies);
  const count = cookies.length;

  try {
    await dependencies.writeClipboardText(text);
    return {
      status: 'success',
      text,
      count
    };
  } catch {
    return {
      status: 'clipboard-failed',
      errorCode: COPY_ERROR_CODES.ClipboardWriteFailed,
      text,
      count
    };
  }
}

export async function copyCurrentTabCookiesUsingDefaultAdapters(): Promise<CopyCurrentTabCookiesResult> {
  return await copyCurrentTabCookies(defaultCopyCurrentTabCookiesDependencies);
}

export default copyCurrentTabCookiesUsingDefaultAdapters;
