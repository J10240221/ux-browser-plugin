import { COPY_ERROR_CODES, type CopyErrorCode } from './errors';
import { formatAsCookieHeader, type CookieLike } from './formatters';

export type CopyCurrentTabCookiesTab = {
  url?: string | null;
};

export type CopyCurrentTabCookiesDependencies = {
  getCookiesForUrl: (url: string) => Promise<CookieLike[]> | CookieLike[];
  writeClipboardText: (text: string) => Promise<void> | void;
};

export type CopyCurrentTabCookiesSuccessResult = {
  status: 'success';
  text: string;
  count: number;
};

export type CopyCurrentTabCookiesErrorResult = {
  status: 'error';
  errorCode: CopyErrorCode;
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
  tab: CopyCurrentTabCookiesTab,
  dependencies: CopyCurrentTabCookiesDependencies
): Promise<CopyCurrentTabCookiesResult> {
  try {
    if (!tab.url) {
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

    const cookies = await dependencies.getCookiesForUrl(tab.url);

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
  } catch {
    return {
      status: 'error',
      errorCode: COPY_ERROR_CODES.CookieReadFailed
    };
  }
}
