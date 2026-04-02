export const COPY_ERROR_CODES = {
  UnsupportedPage: 'unsupported-page',
  MissingTabUrl: 'missing-tab-url',
  ActiveTabQueryFailed: 'active-tab-query-failed',
  NoCookies: 'no-cookies',
  CookieReadFailed: 'cookie-read-failed',
  ClipboardWriteFailed: 'clipboard-write-failed'
} as const;

export type CopyErrorCode =
  (typeof COPY_ERROR_CODES)[keyof typeof COPY_ERROR_CODES];
