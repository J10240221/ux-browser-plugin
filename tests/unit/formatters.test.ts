import { describe, expect, it } from 'vitest';
import { COPY_ERROR_CODES } from '../../src/core/errors';
import { formatAsCookieHeader } from '../../src/core/formatters';

describe('formatAsCookieHeader', () => {
  it('formats cookie pairs with semicolon-space separators', () => {
    expect(
      formatAsCookieHeader([
        { name: 'a', value: '1' },
        { name: 'b', value: '2=3' }
      ])
    ).toBe('a=1; b=2=3');
  });

  it('returns empty string for empty cookie list', () => {
    expect(formatAsCookieHeader([])).toBe('');
  });
});

describe('COPY_ERROR_CODES', () => {
  it('exposes the expected result-style error codes', () => {
    expect(COPY_ERROR_CODES).toEqual({
      UnsupportedPage: 'unsupported-page',
      MissingTabUrl: 'missing-tab-url',
      ActiveTabQueryFailed: 'active-tab-query-failed',
      NoCookies: 'no-cookies',
      CookieReadFailed: 'cookie-read-failed',
      ClipboardWriteFailed: 'clipboard-write-failed'
    });
  });
});
