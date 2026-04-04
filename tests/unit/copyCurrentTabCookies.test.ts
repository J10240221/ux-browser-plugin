import { describe, expect, it, vi } from 'vitest';
import { COPY_ERROR_CODES } from '../../src/core/errors';
import { copyCurrentTabCookies } from '../../src/core/copyCurrentTabCookies';

describe('copyCurrentTabCookies', () => {
  it('copies cookies for a normal tab url with multiple cookies', async () => {
    const getActiveTab = vi.fn().mockResolvedValue({
      url: 'https://example.com/app?x=1#hash'
    });
    const getCookiesForUrl = vi.fn().mockResolvedValue([
      { name: 'a', value: '1' },
      { name: 'b', value: '2=3' }
    ]);
    const writeClipboardText = vi.fn().mockResolvedValue(undefined);

    const result = await copyCurrentTabCookies({
      getActiveTab,
      getCookiesForUrl,
      writeClipboardText
    });

    expect(getActiveTab).toHaveBeenCalledTimes(1);
    expect(getCookiesForUrl).toHaveBeenCalledWith(
      'https://example.com/app?x=1#hash'
    );
    expect(writeClipboardText).toHaveBeenCalledWith('a=1; b=2=3');
    expect(result).toEqual({
      status: 'success',
      text: 'a=1; b=2=3',
      count: 2
    });
  });

  it('returns a missing-tab-url error when tab url is absent', async () => {
    const getActiveTab = vi.fn().mockResolvedValue({});
    const getCookiesForUrl = vi.fn();
    const writeClipboardText = vi.fn();

    const result = await copyCurrentTabCookies({
      getActiveTab,
      getCookiesForUrl,
      writeClipboardText
    });

    expect(getActiveTab).toHaveBeenCalledTimes(1);
    expect(getCookiesForUrl).not.toHaveBeenCalled();
    expect(writeClipboardText).not.toHaveBeenCalled();
    expect(result).toEqual({
      status: 'error',
      errorCode: COPY_ERROR_CODES.MissingTabUrl
    });
    expect(result).not.toHaveProperty('text');
    expect(result).not.toHaveProperty('count');
  });

  it('returns an unsupported-page error for non-web urls', async () => {
    const getActiveTab = vi.fn().mockResolvedValue({
      url: 'chrome://extensions/'
    });
    const getCookiesForUrl = vi.fn();
    const writeClipboardText = vi.fn();

    const result = await copyCurrentTabCookies({
      getActiveTab,
      getCookiesForUrl,
      writeClipboardText
    });

    expect(getActiveTab).toHaveBeenCalledTimes(1);
    expect(getCookiesForUrl).not.toHaveBeenCalled();
    expect(writeClipboardText).not.toHaveBeenCalled();
    expect(result).toEqual({
      status: 'error',
      errorCode: COPY_ERROR_CODES.UnsupportedPage
    });
    expect(result).not.toHaveProperty('text');
    expect(result).not.toHaveProperty('count');
  });

  it('returns a no-cookies error for an empty cookie list', async () => {
    const getActiveTab = vi.fn().mockResolvedValue({
      url: 'https://example.com/app'
    });
    const getCookiesForUrl = vi.fn().mockResolvedValue([]);
    const writeClipboardText = vi.fn();

    const result = await copyCurrentTabCookies({
      getActiveTab,
      getCookiesForUrl,
      writeClipboardText
    });

    expect(getActiveTab).toHaveBeenCalledTimes(1);
    expect(getCookiesForUrl).toHaveBeenCalledWith('https://example.com/app');
    expect(writeClipboardText).not.toHaveBeenCalled();
    expect(result).toEqual({
      status: 'error',
      errorCode: COPY_ERROR_CODES.NoCookies
    });
    expect(result).not.toHaveProperty('text');
    expect(result).not.toHaveProperty('count');
  });

  it('keeps manual copy text when clipboard write fails', async () => {
    const getActiveTab = vi.fn().mockResolvedValue({
      url: 'https://example.com/app?x=1#hash'
    });
    const getCookiesForUrl = vi.fn().mockResolvedValue([
      { name: 'session', value: 'abc123' }
    ]);
    const writeClipboardText = vi
      .fn()
      .mockRejectedValue(new Error('clipboard blocked'));

    const result = await copyCurrentTabCookies({
      getActiveTab,
      getCookiesForUrl,
      writeClipboardText
    });

    expect(result).toEqual({
      status: 'clipboard-failed',
      errorCode: COPY_ERROR_CODES.ClipboardWriteFailed,
      text: 'session=abc123',
      count: 1
    });
  });

  it('returns a cookie-read-failed error when cookies cannot be read', async () => {
    const getActiveTab = vi.fn().mockResolvedValue({
      url: 'https://example.com/app'
    });
    const getCookiesForUrl = vi
      .fn()
      .mockRejectedValue(new Error('cookie service unavailable'));
    const writeClipboardText = vi.fn();

    const result = await copyCurrentTabCookies({
      getActiveTab,
      getCookiesForUrl,
      writeClipboardText
    });

    expect(getActiveTab).toHaveBeenCalledTimes(1);
    expect(getCookiesForUrl).toHaveBeenCalledWith('https://example.com/app');
    expect(writeClipboardText).not.toHaveBeenCalled();
    expect(result).toEqual({
      status: 'error',
      errorCode: COPY_ERROR_CODES.CookieReadFailed
    });
    expect(result).not.toHaveProperty('text');
    expect(result).not.toHaveProperty('count');
  });

  it('returns an active-tab-query-failed error when the tab query rejects', async () => {
    const getActiveTab = vi
      .fn()
      .mockRejectedValue(new Error('tabs query failed'));
    const getCookiesForUrl = vi.fn();
    const writeClipboardText = vi.fn();

    const result = await copyCurrentTabCookies({
      getActiveTab,
      getCookiesForUrl,
      writeClipboardText
    });

    expect(getActiveTab).toHaveBeenCalledTimes(1);
    expect(getCookiesForUrl).not.toHaveBeenCalled();
    expect(writeClipboardText).not.toHaveBeenCalled();
    expect(result).toEqual({
      status: 'error',
      errorCode: COPY_ERROR_CODES.ActiveTabQueryFailed
    });
    expect(result).not.toHaveProperty('text');
    expect(result).not.toHaveProperty('count');
  });
});
